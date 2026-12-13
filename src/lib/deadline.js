// Plazo garantizado. No usamos AbortSignal.timeout: pasar `signal` anula el timeout_ms
// del SDK y la señal puede perderse por recolección de basura, dejando la petición colgada.
// timeout_ms solo cubre hasta las cabeceras; este temporizador cubre también el cuerpo.
export function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`plazo de ${ms} ms agotado`)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}
