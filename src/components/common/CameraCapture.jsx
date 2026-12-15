import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Fenêtre de prise de photo via la webcam (getUserMedia), pour les ordinateurs :
 * l'attribut capture="environment" d'un <input type="file"> n'est respecté que
 * sur mobile, un navigateur de bureau ouvre toujours l'explorateur de fichiers.
 */
const CameraCapture = ({ open, onClose, onCapture, title = "Photo du colis", fileName = "photo-colis" }) => {
    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const [erreur, setErreur] = useState('');
    const [pret, setPret] = useState(false);

    useEffect(() => {
        if (!open) return undefined;
        let annule = false;
        setErreur('');
        setPret(false);
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false })
            .then((stream) => {
                if (annule) { stream.getTracks().forEach((t) => t.stop()); return; }
                streamRef.current = stream;
                if (videoRef.current) videoRef.current.srcObject = stream;
            })
            .catch((e) => setErreur(
                e?.name === 'NotAllowedError'
                    ? "Accès à la caméra refusé. Autorisez la caméra dans les paramètres du navigateur."
                    : "Aucune caméra disponible sur cet appareil."
            ));
        const onKey = (e) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', onKey);
        return () => {
            annule = true;
            window.removeEventListener('keydown', onKey);
            streamRef.current?.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
        };
    }, [open, onClose]);

    const capturer = () => {
        const video = videoRef.current;
        if (!video?.videoWidth) return;
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.toBlob((blob) => {
            if (!blob) return;
            onCapture(new File([blob], `${fileName}-${Date.now()}.jpg`, { type: 'image/jpeg' }));
            onClose();
        }, 'image/jpeg', 0.85);
    };

    if (!open) return null;

    return createPortal(
        <div className="fixed inset-0 z-[1000] bg-slate-950/90 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Prendre une photo">
            <div className="w-full max-w-2xl bg-slate-900 rounded-2xl overflow-hidden shadow-2xl">
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                    <p className="text-sm font-semibold text-white">{title}</p>
                    <button type="button" onClick={onClose} aria-label="Fermer" className="w-8 h-8 rounded-full hover:bg-white/10 text-white/80 flex items-center justify-center">
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>
                <div className="relative bg-black aspect-video flex items-center justify-center">
                    {erreur ? (
                        <p className="px-6 text-center text-sm text-rose-300">{erreur}</p>
                    ) : (
                        <video ref={videoRef} autoPlay playsInline muted onLoadedMetadata={() => setPret(true)} className="w-full h-full object-contain" />
                    )}
                    {!erreur && !pret && <p className="absolute text-xs text-white/60">Ouverture de la caméra…</p>}
                </div>
                <div className="flex items-center justify-center gap-3 px-4 py-4">
                    <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium text-white/80 hover:bg-white/10">Annuler</button>
                    <button
                        type="button"
                        onClick={capturer}
                        disabled={!pret || !!erreur}
                        className="px-5 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        Capturer
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default CameraCapture;
