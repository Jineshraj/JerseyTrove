import { createContext, useContext } from "react";

export const CatalogOnly = createContext(true);
export const useCatalogOnly = () => useContext(CatalogOnly);
