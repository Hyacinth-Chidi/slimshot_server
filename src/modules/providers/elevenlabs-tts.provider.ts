import { Injectable } from '@nestjs/common';

import { ProviderKind } from '../../generated/prisma/enums';
import { probeKey, requestAudio, requestJson } from './provider-http';
import type { KeyCheck } from './speech-to-text.provider';
import type { ProviderVoice, SynthesizeInput, TextToSpeechProvider } from './text-to-speech.provider';

const API = 'https://api.elevenlabs.io/v1';

/** ElevenLabs' most lifelike model; 10,000 characters a request, far above the app's 2,000 a text. */
const MODEL = 'eleven_multilingual_v2';

interface ElevenLabsVoiceList {
  voices?: Array<{ voice_id?: string; name?: string | null }>;
}

/**
 * ElevenLabs text to speech (elevenlabs.io/docs › Text to speech):
 * `POST /v1/text-to-speech/{voice_id}`, JSON in, audio out. Always MP3 at
 * 44.1 kHz / 128 kbps — what the app's players and the export's decoder read
 * on every phone, as xAI's is. The voices are the account's own: ElevenLabs'
 * defaults and any the owner added from its Voice Library.
 */
@Injectable()
export class ElevenLabsTextToSpeechProvider implements TextToSpeechProvider {
  readonly kind = ProviderKind.elevenlabs;

  synthesize(input: SynthesizeInput, apiKey: string): Promise<Buffer> {
    return requestAudio(
      this.kind,
      `${API}/text-to-speech/${encodeURIComponent(input.voiceId)}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ text: input.text, model_id: MODEL }),
      },
      apiKey,
    );
  }

  async listVoices(apiKey: string): Promise<ProviderVoice[]> {
    const body = await requestJson<ElevenLabsVoiceList>(
      this.kind,
      `${API}/voices`,
      { headers: { 'xi-api-key': apiKey } },
      apiKey,
    );
    return (body.voices ?? [])
      .filter((v): v is { voice_id: string; name?: string | null } => typeof v.voice_id === 'string' && v.voice_id !== '')
      .map((v) => ({ providerVoiceId: v.voice_id, name: v.name ?? null }));
  }

  testKey(apiKey: string): Promise<KeyCheck> {
    return probeKey(this.kind, `${API}/user`, { 'xi-api-key': apiKey }, apiKey);
  }
}
