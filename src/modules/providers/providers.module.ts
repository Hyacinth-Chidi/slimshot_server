import { Module } from '@nestjs/common';

import { CryptoModule } from '../../core/crypto/crypto.module';
import { DeepgramProvider } from './deepgram.provider';
import { ElevenLabsTextToSpeechProvider } from './elevenlabs-tts.provider';
import { ElevenLabsProvider } from './elevenlabs.provider';
import { ProviderCredentialsService } from './provider-credentials.service';
import { ProviderRegistry } from './provider.registry';
import { XaiTextToSpeechProvider } from './xai-tts.provider';
import { XaiProvider } from './xai.provider';

// Static on purpose: admin endpoints and the caption worker must share one
// ProviderCredentialsService, so a key change clears the cache the worker reads.
@Module({
  imports: [CryptoModule],
  providers: [
    DeepgramProvider,
    ElevenLabsProvider,
    XaiProvider,
    XaiTextToSpeechProvider,
    ElevenLabsTextToSpeechProvider,
    ProviderRegistry,
    ProviderCredentialsService,
  ],
  exports: [ProviderCredentialsService],
})
export class ProvidersModule {}
