import { Link } from "react-router-dom";

const Footer = () => {
  return (
    <footer className="w-full bg-black text-white">
      <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3 border-b border-white/10 pb-12">
          {/* Brand Info */}
          <div className="space-y-4">
            <Link to="/" className="text-2xl font-black tracking-tighter text-white">
              JERSEYTROVE
            </Link>
            <p className="text-sm text-white/60 leading-relaxed max-w-xs">
              Crafted kits, retro reissues, and curated drops. Delivered across India.
            </p>
          </div>

          {/* Collections */}
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-white">
              Collections
            </p>
            <ul className="space-y-2 text-xs text-white/60">
              <li>
                <Link to="/latest" className="hover:text-white transition">
                  Latest Drops
                </Link>
              </li>
              <li>
                <Link to="/retro" className="hover:text-white transition">
                  Retro Vault
                </Link>
              </li>
              <li>
                <Link to="/clubs" className="hover:text-white transition">
                  Clubs
                </Link>
              </li>
              <li>
                <Link to="/all" className="hover:text-white transition">
                  Shop All
                </Link>
              </li>
            </ul>
          </div>

          {/* Styles */}
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-white">
              Styles
            </p>
            <ul className="space-y-2 text-xs text-white/60">
              <li>
                <Link to="/all?fitType=Oversize" className="hover:text-white transition">
                  Oversized
                </Link>
              </li>
              <li>
                <Link to="/all?collarType=Collar" className="hover:text-white transition">
                  Collar
                </Link>
              </li>
              <li>
                <Link to="/all?fitType=Normal" className="hover:text-white transition">
                  Normal
                </Link>
              </li>
              <li>
                <Link to="/all?fitType=Full+Sleeve" className="hover:text-white transition">
                  Full Sleeve
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-8 flex items-center justify-between gap-4 text-xs text-white/40">
          <p>© {new Date().getFullYear()} JERSEYTROVE. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
