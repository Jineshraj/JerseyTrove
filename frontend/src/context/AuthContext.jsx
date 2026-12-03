import { useState } from "react";
import { AuthContext } from "./auth";
import { getStoredAuth } from "../utils/api";

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => getStoredAuth());

  const login = (userData) => {
    localStorage.setItem("jt_auth", JSON.stringify(userData));
    setUser(userData);
  };

  const logout = () => {
    localStorage.removeItem("jt_auth");
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
