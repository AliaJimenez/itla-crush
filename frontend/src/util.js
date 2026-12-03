import { useEffect, useState } from 'react';

export const REACTIONS = [
  { type: 'love', emoji: '❤️', label: 'Me encanta' },
  { type: 'wow', emoji: '😍', label: 'Qué lindo' },
  { type: 'aww', emoji: '🥺', label: 'Qué ternura' },
  { type: 'laugh', emoji: '😂', label: 'Me da risa' },
  { type: 'fire', emoji: '🔥', label: 'Qué intenso' },
];

export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'hace un momento';
  const m = s / 60;
  if (m < 60) return `hace ${Math.floor(m)} min`;
  const h = m / 60;
  if (h < 24) return `hace ${Math.floor(h)} h`;
  const d = h / 24;
  if (d < 30) return `hace ${Math.floor(d)} ${Math.floor(d) === 1 ? 'día' : 'días'}`;
  return new Date(iso).toLocaleDateString('es-DO');
}

// Escala de intensidad (1-5): se guarda en la declaración y define el aspecto de la tarjeta.
export const INTENSITY = [
  { level: 1, name: 'Mariposas Leves', emoji: '🌱', color: '#2fa84f', desc: 'Atracción casual, cruzamos miradas en el pasillo o la biblioteca.' },
  { level: 2, name: 'Crush Declarado', emoji: '💛', color: '#d9a900', desc: 'Interés claro, ganas de hablarte en la cafetería.' },
  { level: 3, name: 'Flechazo Fuerte', emoji: '❤️', color: '#ee7d1f', desc: 'Me gustas mucho, me tienes pensando en ti todo el día.' },
  { level: 4, name: 'Amor Intenso', emoji: '🔥', color: '#e0301e', desc: 'Declaración seria y profunda, sin rodeos.' },
  { level: 5, name: 'Pérdida de Criterio', emoji: '🚀', color: '#7a2cff', desc: 'Te vi en el laboratorio y desde entonces no me concentro en nada.' },
];
export const intensityOf = (level) => INTENSITY[(level ?? 3) - 1] ?? INTENSITY[2];

// true mientras la ventana cumple la media query (p. ej. '(min-width: 1240px)').
export function useMedia(query) {
  const [match, setMatch] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

// Re-renderiza cada `ms` para que "hace 5 min" se mantenga fresco.
export function useTick(ms = 30000) {
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

// Reduce una imagen a un cuadrado de `size` px (JPEG) para guardarla como avatar.
export function resizeToAvatar(file, size = 256) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const side = Math.min(img.width, img.height);
      canvas
        .getContext('2d')
        .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen'));
    };
    img.src = url;
  });
}

// Frases de arranque para el botón "Inspírame", por nivel de intensidad.
export const IDEAS = {
  1: [
    'No sé tu nombre, pero siempre coincidimos en el pasillo del segundo piso y ya me sé de memoria a qué hora pasas.',
    'Te vi estudiando en la biblioteca y me distraje más que con cualquier examen. Solo quería que lo supieras.',
    'Cruzamos miradas en el laboratorio y desde entonces me fijo en el reloj esperando que sea la hora de tu clase.',
  ],
  2: [
    'Ya me aprendí tu horario. Un día de estos me atrevo a invitarte un café en la cafetería, sin presión.',
    'Me caes demasiado bien como para seguir callándolo: me interesas, y mucho.',
    'Cada vez que explicas algo en clase me quedo pensando en lo bien que se te da hacer que todo parezca fácil.',
  ],
  3: [
    'Me gustas mucho. Me tienes pensando en ti todo el día, hasta cuando debería estar compilando.',
    'Mi mejor parte del cuatrimestre es verte llegar. Lo digo aquí porque en persona se me traba la lengua.',
    'No quiero que esto se quede en un “qué pena”. Me encantas, y quería que lo supieras antes del próximo parcial.',
  ],
  4: [
    'Sin rodeos: me gustas desde hace meses y ya no quiero seguir fingiendo que solo somos compañeros.',
    'Esto va en serio. Contigo quiero más que trabajos en equipo: quiero conocerte de verdad.',
    'Me declaro oficialmente: eres lo mejor que me ha pasado en este campus, y quiero intentarlo.',
  ],
  5: [
    'Te vi en el laboratorio y desde entonces no me concentro en nada. Mi cerebro hizo kernel panic y tú tienes el único parche.',
    'Perdí el criterio completo: pienso en ti en clase, en el bus y hasta al revisar el código. Dime que no soy el único.',
    'Ya no me sale ni el hola sin tartamudear de nervios. Estoy a tu merced: cafecito, caminata o lo que digas.',
  ],
};
