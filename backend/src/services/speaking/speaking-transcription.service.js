// Speaking Transcription Service - Audio transcription using Gemini
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { geminiConfig, geminiKeyManager } = require("../../config/gemini.config");

class SpeakingTranscriptionService {
  getClient() {
    return new GoogleGenerativeAI(geminiConfig.apiKey);
  }

  /**
   * Transcribe audio file to text using Gemini
   * @param audioUrl - Public URL of audio file
   * @param providedBuffer - Optional in-memory Buffer to avoid re-downloading
   * @param mimeType - Optional MIME type (defaults to audio/mpeg)
   * @returns Transcript text
   */
  async transcribeAudio(audioUrl, providedBuffer = null, mimeType = "audio/mpeg") {
    const maxRetries = Math.max(1, geminiKeyManager.keys.length);
    let lastError;

    // Download once outside the retry loop if buffer was not provided
    const audioBuffer = providedBuffer || (await this.downloadAudioBuffer(audioUrl));
    const base64Audio = audioBuffer.toString("base64");
    const resolvedMimeType =
      typeof mimeType === "string" && mimeType.startsWith("audio/")
        ? mimeType
        : "audio/mpeg";

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const model = this.getClient().getGenerativeModel({
          model: geminiConfig.transcriptionModel,
        });

        const result = await model.generateContent([
          {
            inlineData: {
              mimeType: resolvedMimeType,
              data: base64Audio,
            },
          },
          "Transcribe this English audio accurately. Return only the transcript text, no extra commentary.",
        ]);

        const transcript = result.response.text();

        // Record successful usage
        geminiKeyManager.recordUsage();

        return transcript.trim();
      } catch (error) {
        lastError = error;

        // Check if quota error (429)
        if (
          error.status === 429 ||
          error.message?.includes("429") ||
          error.message?.includes("quota") ||
          error.message?.includes("RESOURCE_EXHAUSTED")
        ) {
          console.log(`⚠️  Transcription quota exceeded on attempt ${attempt + 1}/${maxRetries}`);

          // Try rotating to next key
          if (geminiKeyManager.hasMultipleKeys()) {
            geminiKeyManager.rotateToNextKey();
            console.log("🔄 Retrying transcription with next API key...");
            continue; // Retry with new key
          }
        }

        // Other errors or no more keys - rethrow
        throw error;
      }
    }

    throw lastError;
  }

  /**
   * Download audio file from URL to Buffer
   * @param audioUrl - Public URL of audio file
   * @returns Audio file
   */
  async downloadAudioBuffer(audioUrl) {
    const response = await fetch(audioUrl, {
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      throw new Error(`Failed to download audio: ${response.statusText}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }
}

module.exports = { SpeakingTranscriptionService };
