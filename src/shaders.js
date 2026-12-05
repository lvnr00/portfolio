// Each card is a flat plane bent onto the outside of a large cylinder, so the
// arc curves away from the viewer on both sides.
// The fragment shader shows a window onto the (very tall) email image and can
// scroll through it, like reading the email inside the card.

export const vertexShader = /* glsl */ `
  uniform float uAngle;     // angle of the card centre on the cylinder
  uniform float uRadius;
  uniform float uVelocity;  // carousel speed, bends the card while moving
  uniform float uLift;      // vertical offset for the intro
  uniform float uScale;

  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 p = position * uScale;

    // bow the card toward the viewer with speed
    float r = uRadius + sin(uv.y * 3.14159265) * abs(uVelocity) * 0.6;
    float a = uAngle + p.x / uRadius;

    // cylinder centre sits at z = -R, so the middle card is at z = 0
    vec3 world = vec3(sin(a) * r, p.y + uLift, cos(a) * r - uRadius);
    // a slight wave along the card while it moves
    world.y += sin(uv.x * 3.14159265) * uVelocity * 0.25;

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

export const fragmentShader = /* glsl */ `
  uniform sampler2D uTex;
  uniform float uVisible;   // fraction of the image height visible in the card
  uniform float uScroll;    // 0 = top of the email, 1 = bottom
  uniform float uFocus;     // 1 for the card in the middle
  uniform float uShade;     // brightness, lower further from the middle
  uniform float uAlpha;
  uniform float uVelocity;
  uniform vec2 uSize;       // card size in world units

  varying vec2 vUv;

  float roundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    float v = (1.0 - vUv.y) * uVisible + uScroll * (1.0 - uVisible);
    vec2 st = vec2(vUv.x, 1.0 - v);

    // small chromatic split with speed
    float shift = clamp(uVelocity, -1.0, 1.0) * 0.006;
    vec3 col;
    col.r = texture2D(uTex, st + vec2(shift, 0.0)).r;
    col.g = texture2D(uTex, st).g;
    col.b = texture2D(uTex, st - vec2(shift, 0.0)).b;

    // cards out of focus are darker and partly desaturated
    float g = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(g), col, 0.45 + 0.55 * uFocus);
    col *= uShade;

    // rounded corners
    vec2 p = (vUv - 0.5) * uSize;
    float d = roundedBox(p, uSize * 0.5, 0.06);
    float aa = fwidth(d);
    float mask = 1.0 - smoothstep(-aa, aa, d);

    gl_FragColor = vec4(col, mask * uAlpha);
    #include <colorspace_fragment>
  }
`;
