shader_type canvas_item;
// Analog korku / PS1 tarzı ekran filtresi.
// Bir ColorRect üzerinde, 3D görüntünün üstüne uygulanır.

uniform sampler2D screen_texture : hint_screen_texture, filter_nearest, repeat_disable;

// Piksel bloğunun boyutu (ekran pikseli cinsinden). Büyük = daha iri pikseller.
uniform float pixel_size : hint_range(1.0, 16.0, 1.0) = 3.0;
// Renk sayısı. Küçük = daha sert, eski bilgisayar gibi renkler.
uniform int color_levels : hint_range(2, 64, 1) = 24;
// Kamera kaydı gibi tanecik / parazit.
uniform float grain_strength : hint_range(0.0, 0.3, 0.005) = 0.06;
// Tanecik saniyede kaç kez değişsin. 0 = tamamen sabit, hiç hareket etmez.
uniform float grain_speed : hint_range(0.0, 30.0, 0.5) = 0.0;
// Köşelerin kararması.
uniform float vignette_strength : hint_range(0.0, 1.0, 0.01) = 0.45;
// Yatay tarama çizgileri (CRT / VHS hissi).
uniform float scanline_strength : hint_range(0.0, 0.5, 0.01) = 0.08;
// Renk kanallarının kayması (piksel). 0 = kapalı.
uniform float chromatic_aberration : hint_range(0.0, 8.0, 0.1) = 1.5;

float hash(vec3 p) {
	return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

void fragment() {
	vec2 screen_size = 1.0 / SCREEN_PIXEL_SIZE;

	// Ekranı pixel_size'lık bloklara böl, her bloğun ortasından renk al.
	vec2 block = floor(SCREEN_UV * screen_size / pixel_size);
	vec2 uv = (block * pixel_size + pixel_size * 0.5) / screen_size;

	// Renk kayması (kırmızı sağa, mavi sola).
	vec2 shift = vec2(chromatic_aberration / screen_size.x, 0.0);
	vec3 col;
	col.r = texture(screen_texture, uv + shift).r;
	col.g = texture(screen_texture, uv).g;
	col.b = texture(screen_texture, uv - shift).b;

	// Renkleri azalt.
	float levels = float(color_levels - 1);
	col = floor(col * levels + 0.5) / levels;

	// Tarama çizgileri (her ikinci piksel satırı biraz koyu).
	col *= 1.0 - scanline_strength * mod(block.y, 2.0);

	// Tanecik (grain_speed = saniyede kaç kez değişir, 0 = sabit).
	// Zaman ayrı bir eksen olarak karışıyor, böylece tanecik kaymıyor, sadece titreşiyor.
	float frame = mod(floor(TIME * grain_speed), 256.0);
	float n = hash(vec3(block, frame));
	col += (n - 0.5) * grain_strength;

	// Vinyet.
	float dist = length(SCREEN_UV - 0.5);
	col *= 1.0 - smoothstep(0.3, 0.85, dist) * vignette_strength;

	COLOR = vec4(clamp(col, 0.0, 1.0), 1.0);
}
