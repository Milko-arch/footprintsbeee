import React, { useState, useEffect, useRef, useCallback } from 'react';
import { playApplause } from './services/audioService';

interface SpellingBeeProps {
    word: string;
    onBack: () => void;
    onSuccess: () => void;
    onClose: () => void;
    selectedVoiceLang: string;
    studentName?: string;
}

// Vendor-prefixed SpeechRecognition
const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

const SpellingBee: React.FC<SpellingBeeProps> = ({ word, onBack, onSuccess, onClose, selectedVoiceLang, studentName }) => {
    const [isSupported, setIsSupported] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [attemptResult, setAttemptResult] = useState<'idle' | 'correct' | 'incorrect'>('idle');
    const [feedback, setFeedback] = useState<{ message: string; type: 'info' | 'error' | 'success' }>({ message: 'Spell the word using your voice or keyboard.', type: 'info' });
    const [shake, setShake] = useState(false);
    const recognitionRef = useRef<any | null>(null);

    const [typedLetters, setTypedLetters] = useState<string[]>(Array(word.length).fill(''));
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

    const isComplete = attemptResult === 'correct';

    const speak = useCallback((text: string) => {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        
        const voices = window.speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'));
        if (voices.length > 0) {
            const specificVoice = voices.find(v => v.lang === selectedVoiceLang);
            utterance.voice = specificVoice || voices[0];
            utterance.lang = utterance.voice.lang;
        } else {
            utterance.lang = 'en-US';
        }
        
        window.speechSynthesis.speak(utterance);
    }, [selectedVoiceLang]);

    const handleSuccess = useCallback(() => {
        setAttemptResult('correct');
        const successMessage = studentName ? `Good job, ${studentName}!` : 'Good job!';
        setFeedback({ message: successMessage, type: 'success' });
        playApplause();
        speak(successMessage);
        setTimeout(() => {
            onSuccess();
        }, 2500);
    }, [studentName, speak, onSuccess]);

    const handleIncorrect = useCallback(() => {
        setAttemptResult('incorrect');
        setFeedback({ message: `Not quite! Please try again.`, type: 'error' });
        const encouragementMessage = studentName ? `${studentName}, you can do it, keep trying.` : 'You can do it, keep trying.';
        speak(encouragementMessage);
        setShake(true);
        setTimeout(() => setShake(false), 820);
    }, [studentName, speak]);

    useEffect(() => {
        if (SpeechRecognition) {
            setIsSupported(true);
            const recognition = new SpeechRecognition();
            recognition.continuous = false;
            recognition.lang = selectedVoiceLang;
            recognition.interimResults = false;
            recognition.maxAlternatives = 1;
            recognitionRef.current = recognition;

            recognition.onstart = () => {
                setIsListening(true);
                setFeedback({ message: 'Listening...', type: 'info' });
            };

            recognition.onerror = (event: any) => {
                console.error('Speech recognition error:', event.error);
                let errorMessage = 'Something went wrong. Please try again.';
                if (event.error === 'no-speech') {
                    errorMessage = "I didn't hear that. Please try again.";
                } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                    errorMessage = 'Microphone access is blocked. Please enable it in your browser settings.';
                    setIsSupported(false);
                }
                setFeedback({ message: errorMessage, type: 'error' });
            };

            recognition.onend = () => {
                setIsListening(false);
            };

            recognition.onresult = (event: any) => {
                const transcript = event.results[event.results.length - 1][0].transcript.trim();
                const cleanedAttempt = transcript.replace(/[\s.,-]/g, '').toUpperCase();
                
                if (cleanedAttempt.length === 0) {
                    setFeedback({ message: "I didn't hear anything clearly. Please try again.", type: 'error' });
                    setAttemptResult('incorrect');
                    return;
                }

                const newLetters = Array(word.length).fill('');
                cleanedAttempt.split('').forEach((char, index) => {
                    if (index < word.length) {
                        newLetters[index] = char;
                    }
                });
                setTypedLetters(newLetters);

                if (cleanedAttempt === word.toUpperCase()) {
                    handleSuccess();
                } else {
                    handleIncorrect();
                }
            };
        } else {
            setIsSupported(false);
            setFeedback({ message: 'Speech recognition is not supported by your browser.', type: 'error' });
        }

        return () => {
            if (recognitionRef.current) {
                recognitionRef.current.stop();
            }
            window.speechSynthesis.cancel();
        };
    }, [word, selectedVoiceLang, handleSuccess, handleIncorrect]);

    useEffect(() => {
      // Reset state when the word changes
      setTypedLetters(Array(word.length).fill(''));
      setAttemptResult('idle');
      setFeedback({ message: 'Spell the word using your voice or keyboard.', type: 'info' });
      inputRefs.current = inputRefs.current.slice(0, word.length);
      setTimeout(() => inputRefs.current[0]?.focus(), 100);
    }, [word]);

    const handleCheckWord = (letters: string[]) => {
        if (letters.join('').toUpperCase() === word.toUpperCase()) {
            handleSuccess();
        } else {
            handleIncorrect();
        }
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
        const newLetters = [...typedLetters];
        const value = e.target.value.toUpperCase();
        newLetters[index] = value.slice(-1);
        setTypedLetters(newLetters);

        if (value && index < word.length - 1) {
            inputRefs.current[index + 1]?.focus();
        }

        if (newLetters.every(l => l && l.trim() !== '')) {
            handleCheckWord(newLetters);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
        if (e.key === 'Backspace' && !typedLetters[index] && index > 0) {
            inputRefs.current[index - 1]?.focus();
        }
        if (e.key === 'Enter' && typedLetters.every(l => l && l.trim() !== '')) {
            handleCheckWord(typedLetters);
        }
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>, startIndex: number) => {
        e.preventDefault();
        const pastedText = e.clipboardData.getData('text').toUpperCase();
        if (!pastedText) return;

        const newLetters = [...typedLetters];
        const charsToPaste = pastedText.split('');
        
        let i = startIndex;
        let p = 0;
        while(i < word.length && p < charsToPaste.length) {
            newLetters[i] = charsToPaste[p];
            i++;
            p++;
        }
        setTypedLetters(newLetters);

        const focusIndex = Math.min(startIndex + pastedText.length, word.length);
        if (focusIndex < word.length) {
            inputRefs.current[focusIndex]?.focus();
        } else {
            inputRefs.current[word.length - 1]?.focus();
        }
        
        if (newLetters.every(l => l && l.trim() !== '')) {
            handleCheckWord(newLetters);
        }
    };

    const toggleListening = () => {
        if (!recognitionRef.current || isComplete || !isSupported) return;
        if (isListening) {
            recognitionRef.current.stop();
        } else {
            setAttemptResult('idle');
            recognitionRef.current.start();
        }
    };
    
    const feedbackColor = {
        info: 'text-slate-400',
        error: 'text-red-400',
        success: 'text-green-400',
    }[feedback.type];

    return (
        <div className="absolute inset-0 bg-black bg-opacity-90 flex flex-col items-center justify-center p-4 z-40 animate-fade-in">
             <style>{`
                @keyframes pop-in { 0% { transform: scale(0.5); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
                .animate-pop-in { animation: pop-in 0.3s ease-out forwards; }
                @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.7); } 70% { box-shadow: 0 0 0 25px rgba(239, 68, 68, 0); } 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); } }
                .animate-pulse-red { animation: pulse 2s infinite; }
                @keyframes shake { 10%, 90% { transform: translate3d(-1px, 0, 0); } 20%, 80% { transform: translate3d(2px, 0, 0); } 30%, 50%, 70% { transform: translate3d(-4px, 0, 0); } 40%, 60% { transform: translate3d(4px, 0, 0); } }
                .animate-shake { animation: shake 0.82s cubic-bezier(.36,.07,.19,.97) both; }
                @keyframes fade-in { from { opacity: 0; transform: scale(0.9); } to { opacity: 1; transform: scale(1); } }
                .animate-fade-in { animation: fade-in 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94) both; }
            `}</style>
            
            <button onClick={onClose} className="absolute top-4 right-4 text-5xl font-bold text-white hover:text-gray-300 transition-transform hover:scale-110 z-50" aria-label="Close Spelling Game">&times;</button>
            
            {!isComplete && (
                 <button onClick={onBack} className="absolute top-6 left-6 text-white hover:text-gray-300 transition-all flex items-center gap-2" aria-label="Go Back">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
                    Back
                </button>
            )}

            <div className="text-center">
                <p className="text-slate-400 text-2xl font-light tracking-[0.2em] uppercase">Spell the word</p>
                <div className={`flex flex-wrap justify-center gap-2 md:gap-4 my-8 ${shake ? 'animate-shake' : ''}`}>
                    {typedLetters.map((letter, index) => (
                        <input
                            key={index}
                            ref={el => inputRefs.current[index] = el}
                            type="text"
                            maxLength={1}
                            value={letter}
                            onChange={e => handleInputChange(e, index)}
                            onKeyDown={e => handleKeyDown(e, index)}
                            onPaste={e => handlePaste(e, index)}
                            disabled={isComplete}
                            className="w-16 h-16 md:w-24 md:h-24 bg-slate-800 border-2 border-slate-600 rounded-lg text-4xl md:text-6xl font-bold text-white text-center uppercase focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-all duration-300 caret-sky-400"
                            autoFocus={index === 0}
                            autoComplete="off"
                            aria-label={`Letter ${index + 1}`}
                        />
                    ))}
                </div>
                
                <p className={`text-xl h-8 transition-colors duration-300 ${feedbackColor}`}>{feedback.message}</p>

                <button 
                    onClick={toggleListening} 
                    disabled={!isSupported || isComplete}
                    className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-full mt-8 mx-auto flex items-center justify-center border-4 transition-all duration-300
                        ${isListening ? 'border-red-500 bg-red-900 animate-pulse-red' : 'border-slate-600 bg-slate-700 hover:border-sky-500'}
                        disabled:bg-slate-800 disabled:border-slate-700 disabled:cursor-not-allowed disabled:opacity-50
                    `}
                    aria-label={isListening ? 'Stop listening' : 'Start listening'}
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className={`h-12 w-12 transition-colors ${isListening ? 'text-red-400' : 'text-white'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                       <path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                    </svg>
                </button>
            </div>

            {isComplete && (
                <div className="absolute inset-0 bg-green-900 bg-opacity-80 flex flex-col items-center justify-center gap-8 p-8 z-50 animate-fade-in">
                    <h2 className="text-5xl sm:text-6xl font-black text-white text-center drop-shadow-lg">{feedback.message}</h2>
                    <p className="text-xl sm:text-2xl text-white animate-pulse">Next word coming up...</p>
                </div>
            )}
        </div>
    );
};

export default SpellingBee;