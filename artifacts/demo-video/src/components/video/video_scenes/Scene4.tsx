import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene4() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 2000),
      setTimeout(() => setPhase(2), 6000),
      setTimeout(() => setPhase(3), 12000),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <motion.div 
      className="absolute inset-0 flex items-center justify-center p-24"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, y: -50 }}
      transition={{ duration: 0.5 }}
    >
      <div className="w-full flex flex-col gap-12">
        <motion.div className="flex justify-between items-end border-b border-white/20 pb-4">
          <div className="text-2xl font-mono text-white/50">ON-CHAIN SPLIT REBALANCE</div>
          <motion.div 
            initial={{ opacity: 0 }}
            animate={phase >= 3 ? { opacity: 1 } : { opacity: 0 }}
            className="text-xl font-display text-yellow px-4 py-2 border border-yellow/50 bg-yellow/10 rounded"
          >
            +500 bps PROTOCOL FEE ON EVERY SWAP
          </motion.div>
        </motion.div>

        <div className="space-y-8 mt-8">
          <div className="flex items-center gap-8">
            <div className="w-48 font-mono text-2xl text-primary">POSTER</div>
            <div className="flex-1 h-16 bg-white/5 relative overflow-hidden">
              <motion.div 
                className="absolute top-0 left-0 bottom-0 bg-primary"
                initial={{ width: '15%' }}
                animate={phase >= 1 ? { width: '24%' } : { width: '15%' }}
                transition={{ duration: 2, ease: "anticipate" }}
              />
            </div>
            <div className="w-48 font-mono text-3xl font-bold text-right text-white">
              <motion.span>{phase >= 1 ? '2400' : '1500'}</motion.span> bps
            </div>
          </div>

          <div className="flex items-center gap-8">
            <div className="w-48 font-mono text-2xl text-magenta">LURKER</div>
            <div className="flex-1 h-16 bg-white/5 relative overflow-hidden">
              <motion.div 
                className="absolute top-0 left-0 bottom-0 bg-magenta"
                initial={{ width: '22%' }}
                animate={phase >= 2 ? { width: '11%' } : { width: '22%' }}
                transition={{ duration: 2, ease: "anticipate" }}
              />
            </div>
            <div className="w-48 font-mono text-3xl font-bold text-right text-white">
              <motion.span>{phase >= 2 ? '1100' : '2200'}</motion.span> bps
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}