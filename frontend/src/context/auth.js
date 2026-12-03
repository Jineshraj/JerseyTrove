import { createContext, useContext } from "react";

export const AuthContext = createContext(null);

//  Custom hook for easy importing

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
