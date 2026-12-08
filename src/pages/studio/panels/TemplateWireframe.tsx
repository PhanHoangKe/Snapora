import type { Template } from '../../../core/templates/types';

/** Sơ đồ khung của template — nhẹ hơn render ảnh thật và đọc được ở kích thước nhỏ. */
export function TemplateWireframe({ template }: { template: Template }) {
  return (
    <div
      className="relative w-full bg-card ring-1 ring-line"
      style={{ aspectRatio: `${template.width} / ${template.height}` }}
      aria-hidden="true"
    >
      {template.layers.map((layer, index) => {
        if (layer.kind === 'slot') {
          return (
            <div
              key={`s-${index}`}
              className="absolute bg-ink/20"
              style={{
                left: `${(layer.x / template.width) * 100}%`,
                top: `${(layer.y / template.height) * 100}%`,
                width: `${(layer.w / template.width) * 100}%`,
                height: `${(layer.h / template.height) * 100}%`,
                borderRadius: layer.radius ? `${Math.min(3, layer.radius / 4)}px` : undefined,
              }}
            />
          );
        }
        if (layer.kind === 'text') {
          return (
            <div
              key={`t-${index}`}
              className="absolute bg-ink/12"
              style={{
                left: `${(layer.x / template.width) * 100}%`,
                top: `${(layer.y / template.height) * 100}%`,
                width: `${Math.min(layer.w, layer.size * 7) / template.width * 100}%`,
                height: `${Math.max(2, layer.size * 0.34) / template.height * 100}%`,
              }}
            />
          );
        }
        if (layer.kind === 'line') {
          const isHorizontal = Math.abs(layer.y2 - layer.y1) < Math.abs(layer.x2 - layer.x1);
          return (
            <div
              key={`l-${index}`}
              className="absolute bg-ink/12"
              style={
                isHorizontal
                  ? {
                      left: `${(Math.min(layer.x1, layer.x2) / template.width) * 100}%`,
                      top: `${(layer.y1 / template.height) * 100}%`,
                      width: `${(Math.abs(layer.x2 - layer.x1) / template.width) * 100}%`,
                      height: '1px',
                    }
                  : {
                      left: `${(layer.x1 / template.width) * 100}%`,
                      top: `${(Math.min(layer.y1, layer.y2) / template.height) * 100}%`,
                      width: '1px',
                      height: `${(Math.abs(layer.y2 - layer.y1) / template.height) * 100}%`,
                    }
              }
            />
          );
        }
        return null;
      })}
    </div>
  );
}
