import { motion } from 'framer-motion';

// Lightweight animated highway backdrop. Two lorries drift across; CSS lane dashes scroll.
export default function Highway() {
  return (
    <div className="highway" aria-hidden>
      <div className="road" />
      <div className="lane" />
      {[
        { emoji: '🚚', dur: 16, delay: 0, bottom: '21%' },
        { emoji: '🚛', dur: 22, delay: 6, bottom: '24%' },
      ].map((l, i) => (
        <motion.div
          key={i}
          className="lorry"
          style={{ bottom: l.bottom }}
          initial={{ x: '-12vw' }}
          animate={{ x: '112vw' }}
          transition={{ duration: l.dur, delay: l.delay, repeat: Infinity, ease: 'linear' }}
        >
          {l.emoji}
        </motion.div>
      ))}
    </div>
  );
}
