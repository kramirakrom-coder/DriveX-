export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speech synthesis cancellation errors
  }
}

export function speakInstruction(
  text: string,
  enabled: boolean,
  lang: 'ru-RU' | 'en-US' = 'ru-RU'
): void {
  if (!enabled || !text.trim() || !isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 1.02;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const langPrefix = lang.split('-')[0].toLowerCase();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));

    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // Graceful no-op if browser blocks autoplay speech
  }
}

export function startVoiceSearch(
  onResult: (transcript: string) => void,
  onError: (message: string) => void,
  onEnd: () => void,
  lang = 'ru-RU'
): (() => void) | null {
  if (!isSpeechRecognitionSupported()) {
    onError('Голосовой ввод не поддерживается в этом браузере.');
    onEnd();
    return null;
  }

  const w = window as unknown as {
    SpeechRecognition?: new () => any;
    webkitSpeechRecognition?: new () => any;
  };
  const RecognitionCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!RecognitionCtor) {
    onError('Голосовой ввод недоступен.');
    onEnd();
    return null;
  }

  const recognition = new RecognitionCtor();
  recognition.lang = lang;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  let finished = false;

  recognition.onresult = (event: any) => {
    const transcript = event?.results?.[0]?.[0]?.transcript;
    if (typeof transcript === 'string' && transcript.trim()) {
      onResult(transcript.trim());
    }
  };

  recognition.onerror = (event: any) => {
    const code = event?.error;
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      onError('Доступ к микрофону запрещён. Разрешите микрофон в настройках браузера.');
    } else if (code === 'no-speech') {
      onError('Речь не распознана. Попробуйте произнести адрес ещё раз.');
    } else if (code !== 'aborted') {
      onError('Не удалось распознать голосовой запрос.');
    }
  };

  recognition.onend = () => {
    if (!finished) {
      finished = true;
      onEnd();
    }
  };

  try {
    recognition.start();
  } catch {
    onError('Не удалось запустить распознавание речи.');
    onEnd();
    return null;
  }

  return () => {
    if (!finished) {
      finished = true;
      try {
        recognition.stop();
      } catch {
        // Ignore stop errors
      }
      onEnd();
    }
  };
}
