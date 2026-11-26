import { ElevenLabsTextToSpeechProvider } from './elevenlabs-tts.provider';
import { ProviderError } from './provider-error';

const KEY = 'el-test-key-0123456789';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function mp3(bytes: number[]): Response {
  return new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'audio/mpeg' } });
}

describe('ElevenLabsTextToSpeechProvider', () => {
  const provider = new ElevenLabsTextToSpeechProvider();
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  it('sends the text and Multilingual v2, and asks for MP3 at 44.1 kHz / 128 kbps', async () => {
    fetchMock.mockResolvedValue(mp3([0xff, 0xfb, 0x90, 0x44]));
    const audio = await provider.synthesize({ text: 'Hello there.', voiceId: 'vo/ice' }, KEY);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.elevenlabs.io/v1/text-to-speech/vo%2Fice?output_format=mp3_44100_128');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'xi-api-key': KEY, 'content-type': 'application/json' });
    expect(JSON.parse(init.body as string)).toEqual({ text: 'Hello there.', model_id: 'eleven_multilingual_v2' });
    expect([...audio]).toEqual([0xff, 0xfb, 0x90, 0x44]);
  });

  it("lists the account's voices", async () => {
    fetchMock.mockResolvedValue(
      json(200, {
        voices: [
          { voice_id: 'a1', name: 'Rachel' },
          { voice_id: '', name: 'x' },
          { name: 'y' },
          { voice_id: 'b2', name: null },
        ],
      }),
    );
    await expect(provider.listVoices(KEY)).resolves.toEqual([
      { providerVoiceId: 'a1', name: 'Rachel' },
      { providerVoiceId: 'b2', name: null },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.elevenlabs.io/v1/voices');
    expect(init.headers).toEqual({ 'xi-api-key': KEY });
  });

  it('tests a key against the account', async () => {
    fetchMock.mockResolvedValue(json(200, { subscription: { tier: 'creator' } }));
    await expect(provider.testKey(KEY)).resolves.toMatchObject({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.elevenlabs.io/v1/user');
    expect(init.headers).toEqual({ 'xi-api-key': KEY });
  });

  it('a refused key is not retried', async () => {
    fetchMock.mockResolvedValue(json(401, { detail: { status: 'invalid_api_key', message: `Invalid API key ${KEY}` } }));
    const error = await provider.synthesize({ text: 'Hi.', voiceId: 'a1' }, KEY).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).status).toBe(401);
    expect((error as ProviderError).retryable).toBe(false);
    expect((error as ProviderError).message).not.toContain(KEY);
  });
});
