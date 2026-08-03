// Fixed background: real port image + an animated lorry GIF driving across the road.
// Assets live in client/public: port.webp and lorry.gif (both tiny, generated locally).
export default function Hero() {
  return (
    <div className="nh" aria-hidden>
      <div className="nh-port" style={{ backgroundImage: "url('/port.webp')" }} />
      <div className="nh-fade" />
      <div className="nh-clouds" />
      <div className="nh-fog" />
      <div className="nh-road" />
      <img className="nh-lorry" src="/lorry.gif" alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
      <img className="nh-lorry l2" src="/lorry.gif" alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
    </div>
  );
}
