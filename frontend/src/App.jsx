//FONTS
import "@fontsource/dm-sans"; // Defaults to weight 400
import "@fontsource/dm-sans/700.css"; // Bold
import "@fontsource/dm-sans/900.css"; // Black

import { BrowserRouter as Router } from "react-router-dom";
import AppRoutes from "./routes/AppRoutes";
import { Toaster } from "sonner";

import { useEffect, useState } from "react";
import { CatalogOnly } from "./context/store";
import API_BASE_URL from "./utils/api";

const App = () => {
  const [catalogOnly, setCatalogOnly] = useState(null);
  const [mailSetup, setMailSetup] = useState(false);
  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/config/store`, { signal: AbortSignal.timeout(10000) })
      .then((response) => response.ok ? response.json() : { catalogOnly: true })
      .then((config) => {
        if (!active) return;
        setMailSetup(config.mailSetup === true);
        setCatalogOnly(config.catalogOnly !== false);
      })
      .catch(() => { if (active) setCatalogOnly(true); });
    return () => { active = false; };
  }, []);
  return (
    <Router>
      <Toaster position="top-center" richColors />
      <CatalogOnly.Provider value={catalogOnly}>
        <AppRoutes mailSetup={mailSetup} />
      </CatalogOnly.Provider>
    </Router>
  );
};

export default App;
