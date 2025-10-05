import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Word, WordStatus, Student } from './types';
import { parseExcelFile } from './services/excelService';
import { generateAudio, availableVoices } from './services/ttsService';
import { createZip } from './services/zipService';
import { generatePhonetic } from './services/phoneticService';
import Roulette from './Roulette';
import WordItem from './WordItem';

// Loaded from CDN in index.html
declare const JSZip: any;

const backgroundColors = [
    // Pastels
    '#fecaca', '#fed7aa', '#fef08a', '#d9f99d', '#a7f3d0', '#bfdbfe', 
    '#e9d5ff', '#fbcfe8', '#d1d5db', '#f5f5f4',
    // Vibrant & Dark
    '#14b8a6', '#4338ca', '#c2410c', '#be185d', '#1e3a8a', 
    '#86198f', '#166534', '#374151', '#0f172a'
];

interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error';
}

const findBestStreamElementsVoice = (systemVoice: SpeechSynthesisVoice | undefined): string => {
    if (!systemVoice) {
        return availableVoices[0].value; // Default to Joanna
    }

    const lang = systemVoice.lang.replace(/_/, '-');
    const name = systemVoice.name.toLowerCase();

    // Infer gender
    const maleKeywords = ['male', 'david', 'mark', 'matthew', 'brian'];
    const femaleKeywords = ['female', 'zira', 'hazel', 'susan', 'joanna', 'ivy', 'amy', 'nicole', 'salli'];
    let gender: 'male' | 'female' | 'child' | undefined;
    if (name.includes('child') || name.includes('ivy')) {
        gender = 'child';
    } else if (maleKeywords.some(kw => name.includes(kw))) {
        gender = 'male';
    } else if (femaleKeywords.some(kw => name.includes(kw))) {
        gender = 'female';
    }

    // Find best match in availableVoices
    const matchingVoices = availableVoices.filter(v => v.lang === lang);

    if (matchingVoices.length > 0) {
        if (gender) {
            // Try to match gender
            if (gender === 'child') {
                const childVoice = matchingVoices.find(v => v.value === 'Ivy');
                if (childVoice) return childVoice.value;
            }
            const genderMatch = matchingVoices.find(v => v.gender === gender);
            if (genderMatch) return genderMatch.value;
        }
        // Fallback to first voice for that language
        return matchingVoices[0].value;
    }
    
    // Fallback to a default US voice if language doesn't match
    if (gender === 'male') return 'Matthew';
    if (gender === 'child') return 'Ivy';
    return 'Joanna'; // Default female US
};

const App: React.FC = () => {
  const [courseName, setCourseName] = useState<string>('');
  const [words, setWords] = useState<Word[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [studentsText, setStudentsText] = useState<string>('');
  const [rate, setRate] = useState<number>(1);
  const [pitch, setPitch] = useState<number>(1);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isRouletteOpen, setIsRouletteOpen] = useState<boolean>(false);
  const [rouletteBackground, setRouletteBackground] = useState<string | null>(null);
  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const voicesLoadedRef = useRef(false);
  
  const selectedSystemVoice = useMemo(() => {
    return systemVoices.find(v => v.voiceURI === selectedVoiceURI);
  }, [systemVoices, selectedVoiceURI]);

  useEffect(() => {
    const loadVoices = () => {
        const voices = window.speechSynthesis.getVoices()
            .filter(v => v.lang.startsWith('en'))
            .sort((a, b) => a.name.localeCompare(b.name));
        
        if (voices.length === 0) return;

        setSystemVoices(voices);
        
        if (!voicesLoadedRef.current) {
            const defaultVoice = voices.find(v => v.default) || voices[0];
            setSelectedVoiceURI(defaultVoice.voiceURI);
            voicesLoadedRef.current = true;
        }
    };
    window.speechSynthesis.onvoiceschanged = loadVoices;
    loadVoices();

    return () => {
        window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);
  
  const parsedStudents = useMemo<Student[]>(() => {
    return studentsText
        .split('\n')
        .filter(line => line.trim() !== '')
        .map(line => {
            const parts = line.split(',').map(p => p.trim());
            return {
                name: parts[0] || 'Unnamed Student',
                grade: parts.length > 1 ? parts[1] : null,
            };
        });
  }, [studentsText]);

  const addToast = (message: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    const wordList = e.target.value.split('\n').filter(w => w.trim() !== '');
    setWords(wordList.map((text, index) => ({ id: index, text: text.trim(), status: WordStatus.Pending, audioBlob: null, phonetic: null })));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const wordList = await parseExcelFile(file);
        setInputText(wordList.join('\n'));
        setWords(wordList.map((text, index) => ({ id: index, text: text.trim(), status: WordStatus.Pending, audioBlob: null, phonetic: null })));
        if (!courseName) {
          setCourseName(file.name.replace(/\.[^/.]+$/, ""));
        }
        addToast(`${wordList.length} words loaded from Excel.`);
      } catch (error) {
        addToast('Error parsing Excel file.', 'error');
        console.error(error);
      }
    }
  };

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.name.toLowerCase().endsWith('.zip')) {
        addToast("Please select a ZIP file.", 'error');
        return;
    }

    const jszip = new JSZip();
    try {
        const zip = await jszip.loadAsync(file);
        
        // If no words are present, populate the list from the ZIP file
        if (words.length === 0) {
            const newWords: Omit<Word, 'id'>[] = [];
            const promises: Promise<void>[] = [];

            zip.forEach((relativePath, zipEntry) => {
                if (zipEntry.dir || !relativePath.toLowerCase().endsWith('.mp3')) {
                    return;
                }
                const filename = (relativePath.split('/').pop()?.replace(/\.mp3$/i, ''))?.trim() || '';
                if (!filename) return;

                const promise = zipEntry.async('blob').then(blob => {
                    newWords.push({
                        text: filename.replace(/_/g, ' '),
                        status: WordStatus.Done,
                        audioBlob: new Blob([blob], { type: 'audio/mpeg' }),
                        phonetic: null,
                    });
                });
                promises.push(promise);
            });

            await Promise.all(promises);
            newWords.sort((a, b) => a.text.localeCompare(b.text));
            const finalWords = newWords.map((word, index) => ({ ...word, id: index }));
            
            if (finalWords.length > 0) {
                setWords(finalWords);
                setInputText(finalWords.map(w => w.text).join('\n'));
                if (!courseName) {
                    setCourseName(file.name.replace(/\.zip$/i, ""));
                }
                addToast(`${finalWords.length} words loaded from ZIP.`);
            } else {
                addToast("No valid MP3s found in ZIP.", 'error');
            }
        
        } else {
            // Match ZIP files against the existing word list
            const updatedWords = [...words];
            let filesProcessed = 0;
            const wordMap = new Map<string, number>();
            words.forEach((word, index) => {
                const sanitizedText = word.text.trim().replace(/[^a-z0-9]/gi, '_').toLowerCase();
                wordMap.set(sanitizedText, index);
            });

            const promises: Promise<void>[] = [];
            zip.forEach((relativePath, zipEntry) => {
                if (zipEntry.dir || !relativePath.toLowerCase().endsWith('.mp3')) return;
                const sanitizedFilename = (relativePath.split('/').pop()?.replace(/\.mp3$/i, ''))?.trim().toLowerCase() || '';
                if (!sanitizedFilename) return;

                if (wordMap.has(sanitizedFilename)) {
                    const wordIndex = wordMap.get(sanitizedFilename)!;
                    const promise = zipEntry.async('blob').then(blob => {
                        updatedWords[wordIndex] = { ...updatedWords[wordIndex], status: WordStatus.Done, audioBlob: new Blob([blob], { type: 'audio/mpeg' }) };
                        filesProcessed++;
                    });
                    promises.push(promise);
                }
            });

            await Promise.all(promises);

            if (filesProcessed > 0) setWords(updatedWords);
            addToast(`${filesProcessed} MP3s matched and loaded.`);
        }

    } catch (error: any) {
        console.error("Error processing ZIP file:", error);
        addToast(`Error reading ZIP: ${error.message}`, 'error');
    }
    e.target.value = '';
  };

  const handleRouletteBackgroundChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (event) => setRouletteBackground(event.target?.result as string);
        reader.readAsDataURL(file);
    } else if (file) {
        addToast("Please select a valid image file.", 'error');
    }
    e.target.value = '';
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (event) => setLogoSrc(event.target?.result as string);
        reader.readAsDataURL(file);
    } else if (file) {
        addToast("Please select a valid image file.", 'error');
    }
    e.target.value = '';
  };

  const handleTestVoice = () => {
    if (!selectedSystemVoice) return;
    const utterance = new SpeechSynthesisUtterance("This is a test of the selected voice.");
    utterance.voice = selectedSystemVoice;
    utterance.lang = selectedSystemVoice.lang;
    utterance.rate = rate;
    utterance.pitch = pitch;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const speakWord = useCallback((text: string) => {
    if (!text || text === 'Spin Again?' || !selectedSystemVoice) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = selectedSystemVoice;
    utterance.lang = selectedSystemVoice.lang;
    utterance.rate = rate;
    utterance.pitch = pitch;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, [selectedSystemVoice, rate, pitch]);
  
  const spellWord = useCallback((text: string) => {
    if (!text || text.trim().length === 0 || !selectedSystemVoice) return;
    window.speechSynthesis.cancel();
    const letters = text.toUpperCase().split('');
    
    letters.forEach((letter, i) => {
      setTimeout(() => {
        const utterance = new SpeechSynthesisUtterance(letter);
        utterance.voice = selectedSystemVoice;
        utterance.lang = selectedSystemVoice.lang;
        utterance.rate = rate * 0.8;
        utterance.pitch = pitch;
        window.speechSynthesis.speak(utterance);
      }, i * 400);
    });
  }, [selectedSystemVoice, rate, pitch]);

  const processWords = async (wordIndices: number[]) => {
    setIsProcessing(true);
    const updatedWords = [...words];
    const streamElementsVoice = findBestStreamElementsVoice(selectedSystemVoice);
    
    for (const wordIndex of wordIndices) {
        const word = updatedWords[wordIndex];
        if (!word.text) continue;

        updatedWords[wordIndex] = { ...word, status: WordStatus.Processing };
        setWords([...updatedWords]);

        try {
            const blob = await generateAudio(word.text, streamElementsVoice);
            const phonetic = await generatePhonetic(word.text).catch(err => {
                console.error(`Phonetic gen failed for "${word.text}":`, err);
                return null;
            });
            updatedWords[wordIndex] = { ...word, status: WordStatus.Done, audioBlob: blob, phonetic };
        } catch (error: any) {
            console.error(`Audio gen failed for "${word.text}":`, error);
            updatedWords[wordIndex] = { ...word, status: WordStatus.Error, audioBlob: null, phonetic: null };
        }
        setWords([...updatedWords]);
    }
    setIsProcessing(false);
  };

  const handleGenerate = () => processWords(words.map((_, index) => index));
  
  const handleRetryFailed = () => processWords(words.reduce((acc, word, i) => (word.status === WordStatus.Error ? [...acc, i] : acc), [] as number[]));
  
  const handleRetrySingle = (wordId: number) => processWords([words.findIndex(w => w.id === wordId)]);

  const handlePlayAudio = (word: Word) => {
    if (word.audioBlob) {
        const audio = new Audio(URL.createObjectURL(word.audioBlob));
        audio.play();
    }
  };

  const handleDownload = () => {
    if (!courseName.trim()) {
      addToast("Please enter a course name.", 'error');
      return;
    }
    createZip(words, courseName);
  };
  
  const { successfulCount, failedCount } = useMemo(() => ({
    successfulCount: words.filter(w => w.status === WordStatus.Done).length,
    failedCount: words.filter(w => w.status === WordStatus.Error).length,
  }), [words]);

  const hasWords = words.length > 0;

  return (
    <>
      <div className="min-h-screen p-4 sm:p-6 lg:p-8">
        <main className="max-w-7xl mx-auto">
          <header className="text-center mb-8">
            {logoSrc && (
              <div className="flex justify-center mb-4">
                <img src={logoSrc} alt="App Logo" className="max-h-24 object-contain" />
              </div>
            )}
            <h1 className="text-4xl sm:text-5xl font-bold text-slate-800">Spelling Bee Footprints</h1>
            <p className="text-slate-600 mt-2 text-lg">Generate audio files and phonetic spellings for your word list.</p>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
            <aside className="lg:col-span-1 space-y-8 lg:sticky top-8">
              <div className="bg-white p-6 rounded-xl shadow-lg">
                <h2 className="text-xl font-bold text-slate-700 mb-4 border-b pb-3">Configuration</h2>
                <div className="space-y-4">
                  <div>
                    <label htmlFor="courseName" className="block text-sm font-medium text-slate-600 mb-1">Course Name</label>
                    <input type="text" id="courseName" value={courseName} onChange={e => setCourseName(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="e.g., English Vocabulary 101" />
                  </div>
                  <div className="flex gap-2 items-end">
                    <div className="flex-grow">
                      <label htmlFor="voice" className="block text-sm font-medium text-slate-600 mb-1">Voice</label>
                      <select id="voice" value={selectedVoiceURI} onChange={e => setSelectedVoiceURI(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" disabled={systemVoices.length === 0}>
                        {systemVoices.length > 0 ? (
                           systemVoices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)
                        ) : (
                          <option>Loading voices...</option>
                        )}
                      </select>
                    </div>
                    <button onClick={handleTestVoice} title="Test Voice" disabled={!selectedSystemVoice} className="p-2 text-slate-500 bg-slate-100 rounded-md hover:bg-indigo-100 hover:text-indigo-600 transition-colors shrink-0 disabled:bg-slate-50 disabled:text-slate-300 disabled:cursor-not-allowed">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" /><path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    </button>
                  </div>
                  <div>
                    <label htmlFor="rate" className="block text-sm font-medium text-slate-600 mb-1">Voice Speed ({rate.toFixed(1)}x)</label>
                    <input type="range" id="rate" min="0.5" max="2" step="0.1" value={rate} onChange={e => setRate(parseFloat(e.target.value))} className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                  </div>
                  <div>
                    <label htmlFor="pitch" className="block text-sm font-medium text-slate-600 mb-1">Voice Pitch ({pitch.toFixed(1)})</label>
                    <input type="range" id="pitch" min="0" max="2" step="0.1" value={pitch} onChange={e => setPitch(parseFloat(e.target.value))} className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-xl shadow-lg">
                <h3 className="text-xl font-bold text-slate-700 mb-4 border-b pb-3">Students</h3>
                <div className="space-y-2">
                  <label htmlFor="student-input" className="block text-sm font-medium text-slate-600">
                    Enter one student per line (e.g., John Doe, 5th Grade)
                  </label>
                  <textarea
                    id="student-input"
                    value={studentsText}
                    onChange={e => setStudentsText(e.target.value)}
                    rows={5}
                    className="w-full p-3 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Alice, 1st Grade&#10;Bob"
                  />
                </div>
              </div>
              
              <div className="bg-white p-6 rounded-xl shadow-lg">
                  <h3 className="text-xl font-bold text-slate-700 mb-4 border-b pb-3">Customization</h3>
                  <div className="space-y-4">
                      <div>
                          <label className="block text-sm font-medium text-slate-600 mb-2">Upload Logo</label>
                          <label htmlFor="logo-upload" className="w-full justify-center inline-flex items-center gap-2 px-4 py-2 border border-slate-300 font-semibold rounded-md shadow-sm text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 cursor-pointer transition-all">
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-slate-500" viewBox="0 0 20 20" fill="currentColor">
                                  <path fillRule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM6.293 6.707a1 1 0 010-1.414l3-3a1 1 0 011.414 0l3 3a1 1 0 01-1.414 1.414L11 5.414V13a1 1 0 11-2 0V5.414L7.707 6.707a1 1 0 01-1.414 0z" clipRule="evenodd" />
                              </svg>
                              Choose Logo
                          </label>
                          <input type="file" id="logo-upload" onChange={handleLogoChange} accept="image/*" className="hidden" />
                      </div>
                      <div>
                          <label className="block text-sm font-medium text-slate-600 mb-2">Roulette Background</label>
                           <label htmlFor="roulette-bg-upload" className="w-full justify-center inline-flex items-center gap-2 px-4 py-2 border border-slate-300 font-semibold rounded-md shadow-sm text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 cursor-pointer transition-all">
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-slate-500" viewBox="0 0 20 20" fill="currentColor">
                                  <path d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z" />
                              </svg>
                              Choose Background
                          </label>
                          <input type="file" id="roulette-bg-upload" onChange={handleRouletteBackgroundChange} accept="image/*" className="hidden" />
                      </div>
                      <div>
                          <label className="block text-sm font-medium text-slate-600 mb-2">Or Pick a Color</label>
                          <div className="flex flex-wrap gap-2">
                              {backgroundColors.map(color => (
                                  <button key={color} onClick={() => setRouletteBackground(color)} className={`w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 ${rouletteBackground === color ? 'border-indigo-500 ring-2 ring-indigo-500' : 'border-slate-300'}`} style={{ backgroundColor: color }} aria-label={`Select color ${color}`} />
                              ))}
                          </div>
                      </div>
                  </div>
              </div>

            </aside>

            <main className="lg:col-span-2 space-y-8">
              <div className="bg-white p-6 rounded-xl shadow-lg">
                <h2 className="text-xl font-bold text-slate-700 mb-4 border-b pb-3">1. Add Words</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="flex flex-col">
                      <label htmlFor="word-input" className="block text-sm font-medium text-slate-600 mb-1">Type or paste words</label>
                      <textarea id="word-input" value={inputText} onChange={handleTextChange} rows={10} className="flex-grow w-full p-3 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="hello&#10;world&#10;example"></textarea>
                  </div>
                  <div className="flex flex-col gap-4">
                      <div className="flex flex-col items-center justify-center bg-slate-50 p-4 rounded-lg border-2 border-dashed border-slate-300 flex-grow">
                          <p className="text-slate-600 mb-2 text-center text-sm font-medium">Load from Excel (.xlsx)</p>
                          <input type="file" id="file-upload" onChange={handleFileChange} accept=".xlsx, .xls" className="text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer w-full"/>
                      </div>
                      <div className="flex flex-col items-center justify-center bg-slate-50 p-4 rounded-lg border-2 border-dashed border-slate-300 flex-grow">
                          <p className="text-slate-600 mb-2 text-center text-sm font-medium">Load from ZIP (.zip)</p>
                          <input type="file" id="zip-upload" onChange={handleZipUpload} accept=".zip" className="text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer w-full"/>
                      </div>
                  </div>
                </div>
              </div>
              
              {hasWords && (
                <div className="bg-white p-6 rounded-xl shadow-lg">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-4 border-b pb-3">
                    <h2 className="text-xl font-bold text-slate-700">2. Generate & Review</h2>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium">
                      <span className="text-green-600 flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg> {successfulCount} Done</span>
                      <span className="text-red-600 flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" /></svg> {failedCount} Failed</span>
                      <span className="text-slate-500 font-bold">{words.length} Total</span>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
                      <button onClick={handleGenerate} disabled={isProcessing} className="w-full justify-center inline-flex items-center gap-2 px-4 py-2.5 border border-transparent font-semibold rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:bg-slate-400 disabled:cursor-not-allowed transition-all">
                        {isProcessing ? 'Processing...' : 'Generate All'}
                      </button>
                      <button onClick={handleDownload} disabled={isProcessing || successfulCount === 0} className="w-full justify-center inline-flex items-center gap-2 px-4 py-2.5 border border-transparent font-semibold rounded-md shadow-sm text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 disabled:bg-slate-400 disabled:cursor-not-allowed transition-all">
                        Download ZIP
                      </button>
                      <button onClick={() => setIsRouletteOpen(true)} disabled={isProcessing || !hasWords} className="w-full justify-center inline-flex items-center gap-2 px-4 py-2.5 border border-transparent font-semibold rounded-md shadow-sm text-white bg-sky-600 hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sky-500 disabled:bg-slate-400 disabled:cursor-not-allowed transition-all">
                        Play Roulette
                      </button>
                      {failedCount > 0 && (
                        <button onClick={handleRetryFailed} disabled={isProcessing} className="md:col-span-2 lg:col-span-3 w-full justify-center inline-flex items-center gap-2 px-4 py-2.5 border border-transparent font-semibold rounded-md shadow-sm text-white bg-orange-500 hover:bg-orange-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 disabled:bg-slate-400 disabled:cursor-not-allowed transition-all">
                          Retry {failedCount} Failed Word(s)
                      </button>
                      )}
                  </div>
                  
                  <div className="max-h-96 overflow-y-auto pr-2 -mr-2 space-y-2">
                      {words.map(word => (
                          <WordItem 
                            key={word.id} 
                            word={word}
                            onRetry={handleRetrySingle}
                            onPlayAudio={handlePlayAudio}
                          />
                      ))}
                  </div>
                </div>
              )}
            </main>
          </div>
        </main>
      </div>

      <div aria-live="assertive" className="fixed inset-0 flex items-end px-4 py-6 pointer-events-none sm:p-6 sm:items-start z-50">
        <div className="w-full flex flex-col items-center space-y-4 sm:items-end">
          {toasts.map(toast => (
            <div key={toast.id} className={`max-w-sm w-full bg-white shadow-lg rounded-lg pointer-events-auto ring-1 ring-black ring-opacity-5 overflow-hidden ${toast.type === 'success' ? 'border-l-4 border-green-500' : 'border-l-4 border-red-500'}`}>
              <div className="p-4">
                <p className="text-sm font-medium text-slate-900">{toast.message}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {isRouletteOpen && <Roulette words={words.map(w => ({ text: w.text, phonetic: w.phonetic }))} students={parsedStudents} onClose={() => setIsRouletteOpen(false)} onSpeak={speakWord} onSpell={spellWord} background={rouletteBackground} logoSrc={logoSrc} selectedVoiceLang={selectedSystemVoice?.lang || 'en-US'} />}
    </>
  );
};

export default App;
