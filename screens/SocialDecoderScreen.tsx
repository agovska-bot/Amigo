
import React, { useState } from 'react';
import { useAppContext } from '../context/AppContext';
import ScreenWrapper from '../components/ScreenWrapper';

// Ова ни кажува што ќе ни одговори Амиго
interface Insight {
  label: string;
  text: string;
  icon: string;
}

const SocialDecoderScreen: React.FC = () => {
  const { language, userName, showToast, t } = useAppContext();
  const [description, setDescription] = useState('');
  const [result, setResult] = useState<{insights: Insight[], victory: string} | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Оваа функција ја анализира ситуацијата што те збунила
  const decodeSocial = async () => {
    if (!description.trim()) return;
    setIsLoading(true);
    try {
      const response = await fetch('/api/gemini/decode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description, userName, language }),
      });
      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed with status ${response.status}`);
      }
      const data = await response.json();
      setResult(data);
    } catch (e) { showToast(t('decoder.retry')); }
    finally { setIsLoading(false); }
  };

  return (
    <ScreenWrapper title={t('decoder.title')}>
      <div className="space-y-6">
        {!result ? (
          <div className="space-y-6 animate-fadeIn">
            {/* Овде го пишуваш текстот за тоа што се случило */}
            <textarea
                className="w-full bg-slate-50 border-2 border-slate-100 p-6 text-xl font-bold outline-none focus:border-teal-400 rounded-3xl h-44 resize-none"
                placeholder={t('decoder.placeholder')}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
            />
            <button 
                onClick={decodeSocial} 
                disabled={isLoading} 
                className="w-full bg-slate-900 text-white font-black py-6 rounded-3xl shadow-lg active:scale-95 disabled:opacity-50 text-xl"
            >
                {isLoading ? t('decoder.analyzing') : t('decoder.analyze')}
            </button>
          </div>
        ) : (
          <div className="space-y-4 animate-fadeIn">
            {/* Амиго ни ги покажува неговите совети */}
            {result.insights.map((item, i) => (
                <div key={i} className="p-5 bg-white rounded-3xl border border-slate-100 shadow-sm">
                    <div className="flex items-center gap-3 mb-2">
                        <span>{item.icon}</span>
                        <h4 className="font-black text-[10px] uppercase text-slate-400">{item.label}</h4>
                    </div>
                    <p className="font-bold text-slate-800">{item.text}</p>
                </div>
            ))}
            <div className="p-6 bg-teal-500 text-white rounded-3xl font-black italic">
                "{result.victory}"
            </div>
            <button onClick={() => setResult(null)} className="w-full text-slate-400 font-bold py-4 underline">
                {t('decoder.back')}
            </button>
          </div>
        )}
      </div>
    </ScreenWrapper>
  );
};

export default SocialDecoderScreen;
