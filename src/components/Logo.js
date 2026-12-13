// Logo recoloreable: la imagen (PNG blanco con transparencia) se usa como máscara y el color
// sale de currentColor. El tamaño lo da la clase (ancho o alto); la proporción, width/height.
// Con `label` se expone como imagen; sin él es decorativo (el texto de al lado ya lo nombra).
export default function Logo({ src, width, height, label, align = "left", className = "" }) {
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  const url = `url(${src})`;
  return (
    <span
      {...a11y}
      className={`logo-mask ${className}`}
      style={{
        aspectRatio: `${width} / ${height}`,
        maskImage: url,
        WebkitMaskImage: url,
        maskPosition: `${align} center`,
        WebkitMaskPosition: `${align} center`,
      }}
    />
  );
}
