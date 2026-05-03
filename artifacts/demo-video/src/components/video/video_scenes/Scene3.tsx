import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function Scene3() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = [
      setTimeout(() => setPhase(1), 2000),
      setTimeout(() => setPhase(2), 8000),
      setTimeout(() => setPhase(3), 16000),
    ];
    return () => timers.forEach(t => clearTimeout(t));
  }, []);

  return (
    <motion.div 
      className="absolute inset-0 flex flex-col p-24"
      initial={{ opacity: 0, x: 100 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, scale: 1.2 }}
      transition={{ duration: 0.5 }}
    >
      <motion.h1 className="text-8xl font-display font-black text-primary mb-12 tracking-tight">
        GROUPCHAT
      </motion.h1>

      <div className="grid grid-cols-2 gap-16 flex-1">
        <div className="space-y-12">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={phase >= 1 ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
            className="text-3xl font-mono text-white"
          >
            &gt; Every group launches a real Bags coin in 30s.<br/>
            &gt; Hold to chat.
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={phase >= 2 ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
            className="text-2xl font-mono text-yellow"
          >
            Every Sunday 00:00 UTC:<br/>
            On-chain activity log read.<br/>
            Royalty splits rebalanced.
          </motion.div>
        </div>

        <motion.div 
          className="border border-primary/40 bg-primary/5 p-8 font-mono text-xl"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={phase >= 3 ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.9 }}
        >
          <div className="text-white/50 mb-4">// Bags updateFeeShare</div>
          <div className="text-primary mb-6">
            score = sqrt(msgs)*5 + reactors + tips*2;
          </div>
          <div className="text-magenta">
            newBps = 0.7*(score/total) + 0.3*carry;
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}