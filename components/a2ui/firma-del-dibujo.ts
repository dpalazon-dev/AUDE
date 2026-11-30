import { createContext } from "react";

/** La firma de un dibujo del tutor ya resuelta por quien lo monta (con la lista de personajes, que solo conoce el cliente); sin ella,
 * la de la superficie. */
export const FirmaDelDibujo = createContext<string | undefined>(undefined);
