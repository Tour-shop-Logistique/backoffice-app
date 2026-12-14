import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const SIZES = { xs: 'w-8 h-8', sm: 'w-10 h-10', md: 'w-14 h-14', lg: 'w-24 h-24', full: 'w-full h-52' };

/**
 * Vignette de la photo d'un colis (colis.photo_url), cliquable pour l'agrandir en plein écran.
 * Ne rend rien si le colis n'a pas de photo.
 */
const ColisPhoto = ({ colis, size = 'sm', className = '' }) => {
    const [ouverte, setOuverte] = useState(false);

    useEffect(() => {
        if (!ouverte) return undefined;
        const onKey = (e) => e.key === 'Escape' && setOuverte(false);
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [ouverte]);

    const url = colis?.photo_url;
    if (!url) return null;
    const code = colis.code_colis || '';

    return (
        <>
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); e.preventDefault(); setOuverte(true); }}
                title="Voir la photo du colis"
                aria-label={`Voir la photo du colis ${code}`}
                className={`group relative shrink-0 ${SIZES[size] || SIZES.sm} rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:border-indigo-400 hover:ring-2 hover:ring-indigo-100 transition-all ${className}`}
            >
                <img src={url} alt={`Photo du colis ${code}`} loading="lazy" className="w-full h-full object-cover" />
                <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                    <svg className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M10 7v6m-3-3h6m4 0a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                </span>
            </button>

            {ouverte && createPortal(
                <div
                    className="fixed inset-0 z-[1000] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={(e) => { e.stopPropagation(); setOuverte(false); }}
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Photo du colis ${code}`}
                >
                    <button
                        type="button"
                        onClick={() => setOuverte(false)}
                        aria-label="Fermer"
                        className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                    >
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                    <figure className="max-w-full max-h-full flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
                        <img src={url} alt={`Photo du colis ${code}`} className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl" />
                        <figcaption className="flex items-center gap-3 text-white/80 text-xs">
                            {code && <span className="font-mono font-bold">{code}</span>}
                            {colis.designation && <span className="truncate max-w-[60vw]">{colis.designation}</span>}
                            <a href={url} target="_blank" rel="noopener noreferrer" className="underline hover:text-white">Ouvrir l'original</a>
                        </figcaption>
                    </figure>
                </div>,
                document.body
            )}
        </>
    );
};

export default ColisPhoto;
