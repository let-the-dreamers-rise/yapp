import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene1() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 500),
      setTimeout(() => setPhase(2), 3500),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <motion.div 
      className="absolute inset-0 flex flex-col items-center justify-center p-20"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.1, filter: 'blur(10px)' }}
      transition={{ duration: 0.5 }}
    >
      <div className="text-center" style={{ perspective: '1000px' }}>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={phase >= 1 ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
          className="text-4xl font-mono text-gray-500 mb-8"
        >
          &gt; Friend.tech paid early holders.
        </motion.div>
        
        <motion.div
          initial={{ opacity: 0, rotateX: -90 }}
          animate={phase >= 2 ? { opacity: 1, rotateX: 0 } : { opacity: 0, rotateX: -90 }}
          transition={{ type: 'spring', damping: 15 }}
          className="text-7xl font-display font-bold text-primary shadow-primary drop-shadow-[0_0_15px_rgba(0,255,65,0.5)]"
        >
          We pay the people who do the work.
        </motion.div>
      </div>
    </motion.div>
  );
}