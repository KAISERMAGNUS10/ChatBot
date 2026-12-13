// Instituciones de Laureate Perú. Módulo compartido entre cliente y servidor: no debe contener secretos.

export const INSTITUTIONS = [
  {
    id: "upc",
    name: "UPC",
    fullName: "Universidad Peruana de Ciencias Aplicadas",
    logo: "/marcas/upc.png",
    width: 213,
    height: 210,
    examples: [
      "¿Qué campus tiene la UPC?",
      "¿Qué facultades hay en la UPC?",
      "Ayúdame a organizar mi ciclo",
    ],
  },
  {
    id: "upn",
    name: "UPN",
    fullName: "Universidad Privada del Norte",
    logo: "/marcas/upn.png",
    width: 351,
    height: 213,
    examples: [
      "¿En qué ciudades está la UPN?",
      "¿Puedo estudiar en la UPN si trabajo?",
      "Ayúdame a organizar mi ciclo",
    ],
  },
  {
    id: "cibertec",
    name: "Cibertec",
    fullName: "Instituto Cibertec",
    logo: "/marcas/cibertec.png",
    width: 324,
    height: 213,
    examples: [
      "¿En qué áreas se enfoca Cibertec?",
      "¿Instituto o universidad? Ayúdame a decidir",
      "Ayúdame a preparar una exposición",
    ],
  },
];

// Ejemplos cuando no se ha elegido institución ("Las tres").
export const DEFAULT_EXAMPLES = [
  "¿En qué se diferencian UPC, UPN y Cibertec?",
  "Ayúdame a descubrir qué estudiar",
  "Trabajo de día. ¿Qué opciones tengo para estudiar?",
];
