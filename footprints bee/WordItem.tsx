import React from 'react';
import { Word, WordStatus } from './types';

interface WordItemProps {
    word: Word;
    onRetry: (id: number) => void;
    onPlayAudio: (word: Word) => void;
}

const WordItem: React.FC<WordItemProps> = ({ word, onRetry, onPlayAudio }) => {
    const renderStatus = () => {
        switch (word.status) {
            case WordStatus.Processing:
                return <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-indigo-600" title="Processing..."></div>;
            case WordStatus.Done:
                return (
                    <button onClick={() => onPlayAudio(word)} className="text-green-500 hover:text-green-700 transition-colors" title="Play Audio">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
                           <path d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" />
                        </svg>
                    </button>
                );
            case WordStatus.Error:
                return (
                     <button onClick={() => onRetry(word.id)} className="text-red-500 hover:text-red-700 transition-colors" title="Retry">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5M4 4l1.5 1.5A9 9 0 0119.5 19.5M20 20l-1.5-1.5A9 9 0 004.5 4.5" />
                        </svg>
                    </button>
                );
            case WordStatus.Pending:
            default:
                return <div className="h-5 w-5 rounded-full bg-slate-300" title="Pending"></div>;
        }
    };

    return (
        <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200 hover:bg-slate-100 hover:border-slate-300 transition-colors duration-200">
            <div className="flex flex-col">
                <span className="text-slate-800 font-semibold">{word.text}</span>
                {word.phonetic && (
                    <span className="text-slate-500 text-sm font-mono">{word.phonetic}</span>
                )}
            </div>
            <div className="flex items-center space-x-3">
                {renderStatus()}
            </div>
        </div>
    );
};

export default WordItem;