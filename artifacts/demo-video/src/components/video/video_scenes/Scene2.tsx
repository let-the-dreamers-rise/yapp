import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene2() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 1000),
      setTimeout(() => setPhase(2), 5000),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <motion.div 
      className="absolute inset-0 flex items-center justify-center"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, x: -100 }}
      transition={{ duration: 0.5 }}
    >
      <div className="flex w-full px-24 gap-12 items-center">
        <div className="w-1/2">
          <motion.h2 
            className="text-6xl font-display font-bold text-magenta mb-8"
            initial={{ opacity: 0, x: -50 }}
            animate={{ opacity: 1, x: 0 }}
          >
            Group chats die.
          </motion.h2>
          
          <motion.p
            className="text-3xl font-mono text-white/80"
            initial={{ opacity: 0 }}
            animate={phase >= 1 ? { opacity: 1 } : { opacity: 0 }}
          >
            Lurkers and early buyers extract all the value.
          </motion.p>
        </div>
        
        <div className="w-1/2 relative h-[60vh]">
          <motion.div 
            className="absolute inset-0 border border-magenta/30 p-8 flex flex-col justify-end"
            initial={{ opacity: 0 }}
            animate={phase >= 2 ? { opacity: 1 } : { opacity: 0 }}
          >
            <div className="text-9xl font-display text-magenta text-center mb-12">0</div>
            <div className="text-2xl font-mono text-center text-white/50">Posters get nothing</div>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}