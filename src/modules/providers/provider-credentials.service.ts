import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';

import { AuditService } from '../../core/audit/audit.service';
import { EnvelopeCryptoService } from '../../core/crypto/envelope-crypto.service';
import { ProviderCapability, ProviderKind } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import { ProviderRegistry } from './provider.registry';
import { PROVIDER_NAMES, type KeyCheck, type SpeechToTextProvider } from './speech-to-text.provider';
import { CAPABLE_PROVIDERS, type TextToSpeechProvider } from './text-to-speech.provider';

export interface ProviderStatus {
  provider: ProviderKind;
  capability: ProviderCapability;
  configured: boolean;
  active: boolean;
  updatedAt: Date | null;
}

export interface ActiveProvider {
  adapter: SpeechToTextProvider;
  apiKey: string;
}

export interface ActiveVoiceProvider {
  adapter: TextToSpeechProvider;
  apiKey: string;
}

/** A capability as the owner reads it in a refusal. */
const CAPABILITY_NAMES: Record<ProviderCapability, string> = {
  [ProviderCapability.speech_to_text]: 'speech to text',
  [ProviderCapability.text_to_speech]: 'text to speech',
};

/**
 * Capabilities that may have more than one provider on: each voice speaks
 * through its own provider. Every other capability has one, which the database
 * enforces (the partial unique index `ProviderCredential_one_active`).
 */
const MANY_ACTIVE: ReadonlySet<ProviderCapability> = new Set([ProviderCapability.text_to_speech]);

/** The decrypted key of a capability's active provider, as cached. */
interface ActiveKey {
  provider: ProviderKind;
  apiKey: string;
}

/** A saved text-to-speech key, decrypted, and whether its provider is on. */
interface VoiceKey {
  apiKey: string;
  isActive: boolean;
}

const ACTIVE_CACHE_MS = 60_000;
const MIN_KEY_LENGTH = 8;
const MAX_KEY_LENGTH = 512;

/**
 * Owns ProviderCredential. Keys go in encrypted and only come out decrypted
 * for a provider call or a key test; nothing here returns one to a caller
 * outside the server.
 */
@Injectable()
export class ProviderCredentialsService {
  // Decrypting per caption job would be a DB read plus AES per job. Every
  // change below clears this, so a replaced key or a switched provider is
  // used by the very next job.
  private readonly activeCache = new Map<ProviderCapability, { value: ActiveKey | null; expiresAt: number }>();
  // Text to speech may have more than one provider on, so its keys are kept by provider.
  private voiceCache: { value: ReadonlyMap<ProviderKind, VoiceKey>; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: EnvelopeCryptoService,
    private readonly registry: ProviderRegistry,
    private readonly audit: AuditService,
  ) {}

  /** The providers that can do [capability] — only these may hold its key. */
  async list(capability: ProviderCapability): Promise<ProviderStatus[]> {
    const rows = await this.prisma.providerCredential.findMany({
      where: { capability },
      select: { provider: true, isActive: true, updatedAt: true },
    });
    return CAPABLE_PROVIDERS[capability].map((provider) => {
      const row = rows.find((r) => r.provider === provider);
      return {
        provider,
        capability,
        configured: row !== undefined,
        active: row?.isActive ?? false,
        updatedAt: row?.updatedAt ?? null,
      };
    });
  }

  async setKey(
    provider: ProviderKind,
    capability: ProviderCapability,
    apiKey: string,
    adminId: string,
  ): Promise<void> {
    this.assertCapable(provider, capability);
    const key = apiKey.trim();
    if (key.length < MIN_KEY_LENGTH || key.length > MAX_KEY_LENGTH) {
      throw new UnprocessableEntityException(
        `apiKey must be ${MIN_KEY_LENGTH}–${MAX_KEY_LENGTH} characters.`,
      );
    }
    // Provider keys never contain whitespace; one that does is a paste mistake,
    // and would fail as an HTTP header with the key quoted in the error.
    if (/\s/.test(key)) {
      throw new UnprocessableEntityException('apiKey must not contain spaces or line breaks.');
    }

    const sealed = this.crypto.encrypt(key);
    const row = await this.prisma.providerCredential.upsert({
      where: { provider_capability: { provider, capability } },
      create: {
        provider,
        capability,
        apiKeyCipher: sealed.cipher,
        keyVersion: sealed.keyVersion,
        updatedById: adminId,
      },
      update: { apiKeyCipher: sealed.cipher, keyVersion: sealed.keyVersion, updatedById: adminId },
      select: { id: true },
    });
    this.clearCaches();

    await this.audit.record({
      actorId: adminId,
      actorType: 'admin',
      action: 'provider.key.set',
      entityType: 'ProviderCredential',
      entityId: row.id,
      after: { provider, capability },
    });
  }

  async removeKey(
    provider: ProviderKind,
    capability: ProviderCapability,
    adminId: string,
  ): Promise<void> {
    const { count } = await this.prisma.providerCredential.deleteMany({
      where: { provider, capability },
    });
    this.clearCaches();
    if (count === 0) return;

    await this.audit.record({
      actorId: adminId,
      actorType: 'admin',
      action: 'provider.key.removed',
      entityType: 'ProviderCredential',
      after: { provider, capability },
    });
  }

  async activate(
    provider: ProviderKind,
    capability: ProviderCapability,
    adminId: string,
  ): Promise<ProviderStatus[]> {
    this.assertCapable(provider, capability);
    const row = await this.prisma.providerCredential.findUnique({
      where: { provider_capability: { provider, capability } },
      select: { id: true, isActive: true },
    });
    if (!row) {
      throw new ConflictException(
        `Add an API key for ${PROVIDER_NAMES[provider]} before making it active.`,
      );
    }

    if (!row.isActive) {
      // Where one provider is on, the others go off first, in the same
      // transaction: the partial unique index refuses two active rows even for
      // an instant. Text to speech leaves them on.
      await this.prisma.$transaction([
        ...(MANY_ACTIVE.has(capability)
          ? []
          : [
              this.prisma.providerCredential.updateMany({
                where: { capability, isActive: true },
                data: { isActive: false, updatedById: adminId },
              }),
            ]),
        this.prisma.providerCredential.update({
          where: { id: row.id },
          data: { isActive: true, updatedById: adminId },
        }),
      ]);
      this.clearCaches();

      await this.audit.record({
        actorId: adminId,
        actorType: 'admin',
        action: 'provider.activated',
        entityType: 'ProviderCredential',
        entityId: row.id,
        after: { provider, capability },
      });
    }

    return this.list(capability);
  }

  async deactivate(
    provider: ProviderKind,
    capability: ProviderCapability,
    adminId: string,
  ): Promise<ProviderStatus[]> {
    const { count } = await this.prisma.providerCredential.updateMany({
      where: { provider, capability, isActive: true },
      data: { isActive: false, updatedById: adminId },
    });

    if (count > 0) {
      this.clearCaches();
      await this.audit.record({
        actorId: adminId,
        actorType: 'admin',
        action: 'provider.deactivated',
        entityType: 'ProviderCredential',
        after: { provider, capability },
      });
    }

    return this.list(capability);
  }

  async test(provider: ProviderKind, capability: ProviderCapability): Promise<KeyCheck> {
    this.assertCapable(provider, capability);
    const row = await this.prisma.providerCredential.findUnique({
      where: { provider_capability: { provider, capability } },
      select: { apiKeyCipher: true, keyVersion: true },
    });
    if (!row) return { ok: false, message: `No key saved for ${PROVIDER_NAMES[provider]}.` };

    const apiKey = this.crypto.decrypt({ cipher: row.apiKeyCipher, keyVersion: row.keyVersion });
    const adapter =
      capability === ProviderCapability.text_to_speech
        ? this.registry.textToSpeechFor(provider)
        : this.registry.speechToTextFor(provider);
    return adapter.testKey(apiKey);
  }

  /** The provider caption jobs should use right now, or null when none is active. */
  async getActive(capability: ProviderCapability): Promise<ActiveProvider | null> {
    const key = await this.activeKey(capability);
    return key ? { adapter: this.registry.speechToTextFor(key.provider), apiKey: key.apiKey } : null;
  }

  /** The provider voice jobs and samples should use right now, or null when none is active. */
  async getActiveTextToSpeech(): Promise<ActiveVoiceProvider | null> {
    const key = await this.activeKey(ProviderCapability.text_to_speech);
    return key ? { adapter: this.registry.textToSpeechFor(key.provider), apiKey: key.apiKey } : null;
  }

  /**
   * A text-to-speech provider's adapter and key, or null with no key saved —
   * and, when [activeOnly], while it is switched off. Samples and Sync take a
   * provider's key on or off, so its voices can be prepared before it goes on;
   * jobs and the app's list take only a provider that is on.
   */
  async textToSpeech(
    provider: ProviderKind,
    { activeOnly }: { activeOnly: boolean },
  ): Promise<ActiveVoiceProvider | null> {
    const key = (await this.voiceKeys()).get(provider);
    if (!key || (activeOnly && !key.isActive)) return null;
    return { adapter: this.registry.textToSpeechFor(provider), apiKey: key.apiKey };
  }

  /** The text-to-speech providers switched on, in CAPABLE_PROVIDERS' order. */
  async activeTextToSpeechProviders(): Promise<ProviderKind[]> {
    const keys = await this.voiceKeys();
    return CAPABLE_PROVIDERS[ProviderCapability.text_to_speech].filter((p) => keys.get(p)?.isActive === true);
  }

  /** Every saved text-to-speech key, decrypted, in one read — cached as the active keys are. */
  private async voiceKeys(): Promise<ReadonlyMap<ProviderKind, VoiceKey>> {
    if (this.voiceCache && this.voiceCache.expiresAt > Date.now()) return this.voiceCache.value;

    const rows = await this.prisma.providerCredential.findMany({
      where: { capability: ProviderCapability.text_to_speech },
      select: { provider: true, isActive: true, apiKeyCipher: true, keyVersion: true },
    });
    const value = new Map<ProviderKind, VoiceKey>(
      rows.map((r) => [
        r.provider,
        { isActive: r.isActive, apiKey: this.crypto.decrypt({ cipher: r.apiKeyCipher, keyVersion: r.keyVersion }) },
      ]),
    );
    this.voiceCache = { value, expiresAt: Date.now() + ACTIVE_CACHE_MS };
    return value;
  }

  private async activeKey(capability: ProviderCapability): Promise<ActiveKey | null> {
    const cached = this.activeCache.get(capability);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const row = await this.prisma.providerCredential.findFirst({
      where: { capability, isActive: true },
      select: { provider: true, apiKeyCipher: true, keyVersion: true },
    });
    const value = row
      ? {
          provider: row.provider,
          apiKey: this.crypto.decrypt({ cipher: row.apiKeyCipher, keyVersion: row.keyVersion }),
        }
      : null;

    this.activeCache.set(capability, { value, expiresAt: Date.now() + ACTIVE_CACHE_MS });
    return value;
  }

  /** Every change to a key or a switch empties both caches, so the very next call reads it. */
  private clearCaches(): void {
    this.activeCache.clear();
    this.voiceCache = null;
  }

  /** A key is only ever taken for a provider that can do the job. */
  private assertCapable(provider: ProviderKind, capability: ProviderCapability): void {
    if (CAPABLE_PROVIDERS[capability].includes(provider)) return;
    throw new UnprocessableEntityException(
      `${PROVIDER_NAMES[provider]} cannot do ${CAPABILITY_NAMES[capability]}.`,
    );
  }
}
