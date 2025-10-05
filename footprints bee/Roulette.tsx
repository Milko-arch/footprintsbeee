import React, { useState, useRef, useCallback, useLayoutEffect, useEffect } from 'react';
import SpellingBee from './SpellingBee';
import { Student } from './types';

interface RouletteProps {
  words: { text: string; phonetic: string | null }[];
  students: Student[];
  onClose: () => void;
  onSpeak: (text: string) => void;
  onSpell: (text: string) => void;
  background?: string | null;
  logoSrc?: string | null;
  selectedVoiceLang: string;
}

const colors = ["#4338ca", "#be185d", "#15803d", "#b45309", "#0e7490", "#a21caf"];
const lightColors = ["#6d28d9", "#db2777", "#16a34a", "#ca8a04", "#0891b2", "#c026d3"];


const SPIN_DURATION_MS = 8000;
const SPIN_DURATION_S = SPIN_DURATION_MS / 1000;

const isColorDark = (hexColor: string): boolean => {
    if (!hexColor || !hexColor.startsWith('#')) return false;
    const hex = hexColor.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    // Using the YIQ formula to determine perceived brightness
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness < 128;
};

const Roulette: React.FC<RouletteProps> = ({ words, students, onClose, onSpeak, onSpell, background, logoSrc, selectedVoiceLang }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const tickIntervalRef = useRef<number | null>(null);
  const spinTimeoutRef = useRef<number | null>(null);
  const clapperRef = useRef<HTMLDivElement>(null);
  const handleSpinRef = useRef<() => void>(() => {});
  
  const [currentWords, setCurrentWords] = useState(words);
  const [studentList, setStudentList] = useState(students);
  const [currentStudentIndex, setCurrentStudentIndex] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const [finalWord, setFinalWord] = useState<{ text: string; phonetic: string | null } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(!!document.fullscreenElement);
  const [isSpellingBeeOpen, setIsSpellingBeeOpen] = useState(false);

  const segments = currentWords.length > 1 ? currentWords.map(w => w.text) : [...currentWords.map(w => w.text), 'Spin Again?'];
  const segmentCount = segments.length;
  const anglePerSegment = 360 / segmentCount;

  // Effect to sync fullscreen state with browser status (e.g., user pressing ESC)
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable full-screen mode: ${err.message} (${err.name})`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const playEndSound = useCallback(() => {
    if (!audioContextRef.current) return;
    const audioContext = audioContextRef.current;
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    gainNode.gain.setValueAtTime(0, audioContext.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.4, audioContext.currentTime + 0.05);

    oscillator.frequency.setValueAtTime(523.25, audioContext.currentTime); // C5
    oscillator.type = 'sine';
    oscillator.start(audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(880.00, audioContext.currentTime + 0.2); // A5

    gainNode.gain.exponentialRampToValueAtTime(0.00001, audioContext.currentTime + 0.5);
    oscillator.stop(audioContext.currentTime + 0.5);
  }, []);

  const drawWheel = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const size = canvas.width / dpr;
    const centerX = size / 2;
    const centerY = size / 2;
    const radius = size / 2 - 10;
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw segments
    for (let i = 0; i < segmentCount; i++) {
      const startAngle = (i * anglePerSegment * Math.PI) / 180;
      const endAngle = ((i + 1) * anglePerSegment * Math.PI) / 180;

      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.arc(centerX, centerY, radius, startAngle, endAngle);
      ctx.closePath();
      
      const grad = ctx.createRadialGradient(centerX, centerY, radius/2, centerX, centerY, radius);
      grad.addColorStop(0, lightColors[i % lightColors.length]);
      grad.addColorStop(1, colors[i % colors.length]);

      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Dividers
    for (let i = 0; i < segmentCount; i++) {
      const startAngle = (i * anglePerSegment * Math.PI) / 180;
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(startAngle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(radius, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Text rendering
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const textRadius = radius * 0.7; // How far from the center to draw the text

    // Calculate the maximum available width and height for the text in a segment.
    const maxWidth = textRadius * (anglePerSegment * Math.PI / 180) * 0.95; // Use 95% of the arc width for padding.
    const maxHeight = radius * 0.4; // Use 40% of the radius for the font height.
    const minFontSize = 12; // Don't allow text to become unreadable.

    for (let i = 0; i < segmentCount; i++) {
        const angle = (i * anglePerSegment + anglePerSegment / 2) * Math.PI / 180;
        let text = segments[i];

        // Determine the optimal font size for this specific word.
        // Start with the maximum possible font size that can fit height-wise.
        let fontSize = Math.floor(maxHeight);
        
        // Then, shrink the font size until the word also fits width-wise.
        while (fontSize > minFontSize) {
            ctx.font = `bold ${fontSize}px 'Poppins', sans-serif`;
            if (ctx.measureText(text).width < maxWidth) {
                break; // This size fits, so we use it.
            }
            fontSize--;
        }

        // Set the final font for drawing.
        ctx.font = `bold ${fontSize}px 'Poppins', sans-serif`;

        // If the word is still too long (even at min font size), it must be truncated.
        if (ctx.measureText(text).width > maxWidth) {
            let truncatedText = text;
            while (truncatedText.length > 2 && ctx.measureText(truncatedText + '…').width > maxWidth) {
                truncatedText = truncatedText.slice(0, -1);
            }
            text = truncatedText + '…';
        }
        
        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.rotate(angle);
        ctx.fillText(text, textRadius, 0);
        ctx.restore();
    }
  }, [segmentCount, segments, anglePerSegment]);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.parentElement) return;
    
    // The parent is now the canvas-container div
    const container = canvas.parentElement;
    const dpr = window.devicePixelRatio || 1;
    // Let CSS handle sizing, just match canvas resolution to it.
    const rect = container.getBoundingClientRect();
    const size = Math.min(rect.width, rect.height);

    if (size > 0) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
        canvas.style.width = `${size}px`;
        canvas.style.height = `${size}px`;

        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.scale(dpr, dpr);
            drawWheel();
        }
    }
  }, [drawWheel]);

  useLayoutEffect(() => {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    return () => window.removeEventListener('resize', resizeCanvas);
  }, [resizeCanvas]);
  
  const playTick = () => {
      const audioCtx = audioContextRef.current;
      clapperRef.current?.classList.add('animate-clapper-tick');
      setTimeout(() => clapperRef.current?.classList.remove('animate-clapper-tick'), 100);

      if (!audioCtx) return;
      
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      gainNode.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);

      oscillator.frequency.setValueAtTime(1000, audioCtx.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(600, audioCtx.currentTime + 0.2);
      
      oscillator.type = 'square';
      oscillator.start(audioCtx.currentTime);
      oscillator.stop(audioCtx.currentTime + 0.2);
  };

  useEffect(() => {
    if (!isSpinning) {
      if (tickIntervalRef.current) {
        clearInterval(tickIntervalRef.current);
        tickIntervalRef.current = null;
      }
      return;
    }

    const setTickInterval = (delay: number) => {
      if (tickIntervalRef.current) clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = window.setInterval(playTick, delay);
    };
    
    setTickInterval(80); // Start fast
    const t1 = setTimeout(() => setTickInterval(150), 3000);
    const t2 = setTimeout(() => setTickInterval(250), 5000);
    const t3 = setTimeout(() => setTickInterval(400), 6500);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      if (tickIntervalRef.current) {
        clearInterval(tickIntervalRef.current);
        tickIntervalRef.current = null;
      }
    };
  }, [isSpinning]);

  // This effect hook handles component cleanup.
  useEffect(() => {
    return () => {
      // Stop any speech synthesis when the roulette is closed.
      window.speechSynthesis.cancel();

      // Clear any active timers to prevent memory leaks.
      if (spinTimeoutRef.current) {
        clearTimeout(spinTimeoutRef.current);
      }
      if (tickIntervalRef.current) {
        clearInterval(tickIntervalRef.current);
      }
    };
  }, []); // Empty dependency array ensures this runs only on mount and unmount.
  
  // Automatically speak the word when a result is determined.
  useEffect(() => {
    if (result && !isSpellingBeeOpen) {
      onSpeak(result);
    }
  }, [result, onSpeak, isSpellingBeeOpen]);

  const handleSpellWord = useCallback((text: string | null) => {
    if (!text || text.trim().length === 0 || text === 'Spin Again?') return;
    onSpell(text);
  }, [onSpell]);
  
  const advanceToNextStudent = useCallback(() => {
    if (studentList.length > 1) {
        setCurrentStudentIndex(prev => (prev + 1) % studentList.length);
    }
  }, [studentList.length]);

  const handleDeleteStudent = (indexToDelete: number) => {
      const newList = studentList.filter((_, i) => i !== indexToDelete);
      setStudentList(newList);

      if (newList.length === 0) {
          setCurrentStudentIndex(0);
          return;
      }

      if (indexToDelete < currentStudentIndex) {
          setCurrentStudentIndex(prev => prev - 1);
      } else if (indexToDelete === currentStudentIndex) {
          setCurrentStudentIndex(prev => prev % newList.length);
      }
  };

  const handleSpin = () => {
    if (isSpinning || currentWords.length === 0) return;
    if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    setIsSpinning(true);
    setResult(null);

    const spinDegrees = Math.floor(5000 + Math.random() * 5000);
    const newRotation = rotation + spinDegrees;
    setRotation(newRotation);

    if(spinTimeoutRef.current) clearTimeout(spinTimeoutRef.current);
    spinTimeoutRef.current = window.setTimeout(() => {
      setIsSpinning(false);
      playEndSound();

      const finalRotation = newRotation % 360;
      const winningAngle = (360 - finalRotation) % 360;
      const winnerIndex = Math.floor(winningAngle / anglePerSegment);
      
      setResult(segments[winnerIndex]);
      spinTimeoutRef.current = null;
    }, SPIN_DURATION_MS);
  };

  // Keep the ref updated with the latest handleSpin function on every render
  useEffect(() => {
    handleSpinRef.current = handleSpin;
  });
  
  const handleSpinAgain = () => {
      window.speechSynthesis.cancel();
      setResult(null);
      advanceToNextStudent();
      setTimeout(() => handleSpinRef.current(), 100);
  }

  const handleCloseResult = () => {
      window.speechSynthesis.cancel();
      setResult(null);
  }

  const handleRemoveWord = () => {
    if (!result || isSpinning || result === 'Spin Again?') return;
  
    const indexToRemove = currentWords.findIndex(w => w.text === result);
  
    if (indexToRemove === -1) {
      setResult(null);
      window.speechSynthesis.cancel();
      return;
    }
    
    const newWords = [
      ...currentWords.slice(0, indexToRemove),
      ...currentWords.slice(indexToRemove + 1),
    ];
  
    window.speechSynthesis.cancel();
    setResult(null);
  
    if (newWords.length === 1) {
      // If only one word remains, it's the final word.
      setFinalWord(newWords[0]);
      onSpeak(newWords[0].text);
    } else if (newWords.length === 0) {
      // This handles the case where the user starts with one word and removes it.
      alert("¡Juego terminado!");
      onClose();
    } else {
      // Otherwise, update the list, advance student, and spin again.
      setCurrentWords(newWords);
      advanceToNextStudent();
      setTimeout(() => handleSpinRef.current(), 300);
    }
  };

  const handleSpellingSuccess = () => {
    if (!result) return;

    const indexToRemove = currentWords.findIndex(w => w.text === result);
    if (indexToRemove === -1) {
        setIsSpellingBeeOpen(false);
        setResult(null);
        return;
    }
    
    const newWords = [
        ...currentWords.slice(0, indexToRemove),
        ...currentWords.slice(indexToRemove + 1),
    ];

    setIsSpellingBeeOpen(false);
    setResult(null);
    window.speechSynthesis.cancel();

    if (newWords.length === 1) {
        setFinalWord(newWords[0]);
        onSpeak(newWords[0].text);
    } else if (newWords.length === 0) {
        alert("¡Juego terminado!");
        onClose();
    } else {
        setCurrentWords(newWords);
        advanceToNextStudent();
        setTimeout(() => handleSpinRef.current(), 300);
    }
  };

  const getBackgroundStyle = (): React.CSSProperties => {
    if (!background) {
        return { backgroundColor: 'white' };
    }
    if (background.startsWith('#')) {
        return { backgroundColor: background };
    }
    return {
        backgroundImage: `url(${background})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
    };
  };

  const backgroundIsImage = background && !background.startsWith('#');
  const backgroundIsDarkColor = background && background.startsWith('#') && isColorDark(background);

  const uiColorClasses = 
      (backgroundIsImage || backgroundIsDarkColor)
      ? 'text-white hover:text-gray-300 drop-shadow-md'
      : 'text-slate-700 hover:text-slate-900';

  const resultWordObject = currentWords.find(w => w.text === result);
  const resultPhonetic = resultWordObject ? resultWordObject.phonetic : null;

  return (
    <div 
      className="fixed inset-0 z-50 flex flex-col lg:flex-row"
      style={getBackgroundStyle()}
    >
      <style>{`
          @keyframes clapper-tick {
              0% { transform: rotate(0deg); }
              50% { transform: rotate(10deg); }
              100% { transform: rotate(0deg); }
          }
          .animate-clapper-tick {
              animation: clapper-tick 0.1s ease-in-out;
          }
          @keyframes fade-in {
              from { opacity: 0; transform: scale(0.9); }
              to { opacity: 1; transform: scale(1); }
          }
          .animate-fade-in { animation: fade-in 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94) both; }
      `}</style>
      
      <button onClick={toggleFullscreen} className={`absolute top-4 left-4 z-50 transition-all hover:scale-110 ${uiColorClasses}`} aria-label={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}>
        {isFullscreen ? (
          <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9V4.5M15 9h4.5M15 9l5.25-5.25M15 15v4.5M15 15h4.5M15 15l5.25 5.25" />
          </svg>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75v4.5m0-4.5h-4.5m4.5 0L15 9m5.25 11.25v-4.5m0 4.5h-4.5m4.5 0L15 15" />
          </svg>
        )}
      </button>

      <button onClick={onClose} className={`absolute top-4 right-4 text-5xl font-bold z-50 transition-transform hover:scale-110 ${uiColorClasses}`} aria-label="Close Roulette">
          &times;
      </button>
      
      {studentList.length > 0 && (
          <aside className="w-full lg:w-64 p-4 shrink-0">
              <div className={`rounded-lg p-3 max-h-40 lg:max-h-full overflow-y-auto shadow-lg ${ (backgroundIsImage || backgroundIsDarkColor) ? 'bg-black/50 text-white' : 'bg-white/70 text-slate-800' } backdrop-blur-sm`}>
                  <h2 className={`text-2xl font-bold mb-4 border-b pb-2 ${ (backgroundIsImage || backgroundIsDarkColor) ? 'border-white/20' : 'border-slate-400/50'}`}>Players</h2>
                  <ul className="space-y-2">
                      {studentList.map((student, index) => (
                          <li
                              key={`${student.name}-${index}`}
                              className={`flex items-center justify-between p-2 rounded-md transition-all duration-300 ${index === currentStudentIndex ? 'bg-indigo-500 text-white shadow-lg scale-105' : 'bg-transparent'}`}
                          >
                              <div className="flex-1 overflow-hidden">
                                  <p className="font-semibold truncate">{student.name}</p>
                                  {student.grade && <p className="text-xs opacity-80">{student.grade}</p>}
                              </div>
                              <button onClick={() => handleDeleteStudent(index)} className="ml-2 p-1 rounded-full opacity-60 hover:opacity-100 hover:bg-white/20">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                              </button>
                          </li>
                      ))}
                  </ul>
              </div>
          </aside>
      )}

      <main className="flex-1 h-full w-full flex flex-col items-center justify-center p-4 gap-4">
          {logoSrc && (
            <div className="z-10">
              <img src={logoSrc} alt="Logo" className="max-h-16 md:max-h-20 drop-shadow-lg" />
            </div>
          )}
          <div 
            className="relative w-[80vmin] h-[80vmin] lg:w-[75vmin] lg:h-[75vmin] flex items-center justify-center transition-transform duration-500 hover:scale-105"
          >
              <div 
                ref={clapperRef}
                className="absolute top-1/2 -translate-y-1/2 left-[calc(100%-25px)] w-12 h-10 bg-gradient-to-l from-slate-200 to-slate-400 shadow-md z-20 origin-right"
                style={{ clipPath: 'polygon(100% 0, 100% 100%, 30% 100%, 0 50%, 30% 0)' }}
              >
                  <div className="w-3 h-3 bg-slate-500 rounded-full absolute top-1/2 right-2 -translate-y-1/2 shadow-inner"></div>
              </div>

              <div 
                className="absolute inset-0 flex items-center justify-center"
                style={{
                    transform: `rotate(${rotation}deg)`,
                    transition: isSpinning ? `transform ${SPIN_DURATION_S}s cubic-bezier(0.25, 1, 0.5, 1)` : 'none'
                }}
              >
                  <canvas ref={canvasRef} />
              </div>

              <button 
                onClick={handleSpin} 
                disabled={isSpinning || currentWords.length === 0}
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[20vmin] h-[20vmin] lg:w-[17vmin] lg:h-[17vmin] max-w-40 max-h-40 rounded-full flex items-center justify-center text-3xl font-black uppercase text-white shadow-xl border-4 border-white/50 transition-all duration-300 hover:scale-110 disabled:scale-100 disabled:bg-slate-500 disabled:cursor-not-allowed z-10"
                style={{
                    background: 'radial-gradient(circle at 50% 40%, #818cf8, #4f46e5)',
                    textShadow: '0 2px 4px rgba(0,0,0,0.4)'
                }}
              >
                SPIN
              </button>
          </div>
      </main>

      {result && !isSpellingBeeOpen && (
          <div className="absolute inset-0 bg-black bg-opacity-80 flex flex-col items-center justify-center gap-6 p-4 sm:p-8 z-30 animate-fade-in">
              <div className="text-center">
                  <p className="text-slate-400 text-xl sm:text-2xl font-light tracking-[0.2em] uppercase">The word is</p>
              </div>

              <div className="flex items-center justify-center gap-4 my-6 text-center">
                <div className="flex flex-col items-center">
                  <p className="w-full text-7xl sm:text-8xl md:text-[12rem] lg:text-[15rem] leading-none font-black text-transparent bg-clip-text bg-gradient-to-b from-white to-slate-300 break-words drop-shadow-lg">{result}</p>
                  {resultPhonetic && (
                      <p className="text-slate-400 text-2xl sm:text-4xl mt-4 font-light font-mono">{resultPhonetic}</p>
                  )}
                </div>
                  {result !== 'Spin Again?' && (
                    <div className="flex flex-col gap-4 self-center">
                      <button 
                        onClick={() => onSpeak(result)} 
                        className="p-2 text-slate-400 rounded-full hover:bg-slate-700 hover:text-white transition-all duration-300 transform hover:scale-110"
                        aria-label="Listen to word"
                        title="Listen to word"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 sm:h-12 sm:w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                        </svg>
                      </button>
                      <button 
                        onClick={() => handleSpellWord(result)} 
                        className="p-2 text-slate-400 rounded-full hover:bg-slate-700 hover:text-white transition-all duration-300 transform hover:scale-110"
                        aria-label="Spell the word"
                        title="Spell the word"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 sm:h-12 sm:w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h12" />
                        </svg>
                      </button>
                    </div>
                  )}
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full max-w-2xl">
                 <button onClick={handleSpinAgain} className="w-full justify-center inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-transform hover:scale-105">
                   Spin Again
                 </button>
                 {result && result !== 'Spin Again?' && (
                    <button onClick={handleRemoveWord} className="w-full justify-center inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 transition-transform hover:scale-105">
                      Eliminar palabra de la ruleta
                    </button>
                 )}
                 {result && result !== 'Spin Again?' && (
                    <button onClick={() => setIsSpellingBeeOpen(true)} className="w-full justify-center inline-flex items-center gap-3 px-6 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-teal-600 hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-teal-500 transition-transform hover:scale-105">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                        </svg>
                        Spell It Yourself
                    </button>
                 )}
                 <button onClick={handleCloseResult} className="w-full justify-center inline-flex items-center px-6 py-3 border border-slate-600 text-base font-medium rounded-md shadow-sm text-slate-300 bg-slate-800 hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-500 transition-transform hover:scale-105 md:col-span-2">
                   Close
                 </button>
              </div>
          </div>
      )}

      {result && isSpellingBeeOpen && (
        <SpellingBee 
            word={result}
            onBack={() => setIsSpellingBeeOpen(false)}
            onSuccess={handleSpellingSuccess}
            onClose={onClose}
            selectedVoiceLang={selectedVoiceLang}
            studentName={studentList[currentStudentIndex]?.name}
        />
      )}

      {finalWord && (
          <div className="absolute inset-0 bg-black bg-opacity-80 flex flex-col items-center justify-center gap-6 p-4 sm:p-8 z-40 animate-fade-in">
              <div className="text-center">
                  <p className="text-emerald-400 text-xl sm:text-2xl font-light tracking-[0.2em] uppercase">Última palabra</p>
              </div>
              
              <div className="flex items-center justify-center gap-4 my-6 text-center">
                <div className="flex flex-col items-center">
                  <p className="w-full text-7xl sm:text-8xl md:text-[12rem] lg:text-[15rem] leading-none font-black text-transparent bg-clip-text bg-gradient-to-b from-white to-slate-300 break-words drop-shadow-lg">{finalWord.text}</p>
                  {finalWord.phonetic && (
                      <p className="text-slate-400 text-2xl sm:text-4xl mt-4 font-light font-mono">{finalWord.phonetic}</p>
                  )}
                </div>
                  <div className="flex flex-col gap-4 self-center">
                    <button 
                      onClick={() => onSpeak(finalWord.text)} 
                      className="p-2 text-slate-400 rounded-full hover:bg-slate-700 hover:text-white transition-all duration-300 transform hover:scale-110"
                      aria-label="Listen to word"
                      title="Listen to word"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 sm:h-12 sm:w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                      </svg>
                    </button>
                    <button 
                      onClick={() => handleSpellWord(finalWord.text)} 
                      className="p-2 text-slate-400 rounded-full hover:bg-slate-700 hover:text-white transition-all duration-300 transform hover:scale-110"
                      aria-label="Spell the word"
                      title="Spell the word"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 sm:h-12 sm:w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h12" />
                      </svg>
                    </button>
                  </div>
              </div>
              
              <div className="w-full max-w-md">
                 <button onClick={onClose} className="w-full justify-center inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition-transform hover:scale-105">
                   Terminar
                 </button>
              </div>
          </div>
      )}
    </div>
  );
};

export default Roulette;