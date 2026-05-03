import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene5() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 2000),
      setTimeout(() => setPhase(2), 5000),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <motion.div 
      className="absolute inset-0 flex flex-col items-center justify-center p-20 bg-[#050505]"
      initial={{ opacity: 0, scale: 1.1 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
    >
      <div className="text-center" style={{ perspective: '1000px' }}>
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={phase >= 1 ? { opacity: 1, y: 0 } : { opacity: 0, y: -20 }}
          className="text-6xl font-display font-bold text-white mb-12 tracking-tight"
        >
          Stop renting attention.<br/>
          <span className="text-primary">Own it.</span>
        </motion.div>
        
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={phase >= 2 ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.8 }}
          transition={{ type: 'spring', damping: 12 }}
          className="text-8xl font-display font-black text-transparent bg-clip-text bg-gradient-to-r from-primary to-yellow drop-shadow-[0_0_30px_rgba(0,255,65,0.4)]"
        >
          GROUPCHAT
        </motion.div>
        
        <motion.div
          initial={{ opacity: 0 }}
          animate={phase >= 2 ? { opacity: 1 } : { opacity: 0 }}
          transition={{ delay: 1 }}
          className="text-2xl font-mono text-white/50 mt-8 tracking-widest"
        >
          BUILT ON BAGS
        </motion.div>
      </div>
    </motion.div>
  );
}