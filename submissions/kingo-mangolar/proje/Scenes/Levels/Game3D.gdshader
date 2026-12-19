shader_type canvas_item;

uniform sampler2D screen_texture : hint_screen_texture, repeat_disable, filter_nearest;

void fragment() {
	vec3 col = texture(screen_texture, SCREEN_UV).rgb;

	// Hafif renk solması
	float gray = dot(col, vec3(0.299, 0.587, 0.114));
	col = mix(col, vec3(gray), 0.25);

	// Görüntü çizgileri
	float lines = sin(SCREEN_UV.y * 900.0) * 0.025;
	col -= lines;

	// Görüntü paraziti
	float noise = fract(
		sin(dot(SCREEN_UV * TIME, vec2(12.9898, 78.233)))
		* 43758.5453
	);

	col += (noise - 0.5) * 0.035;

	COLOR = vec4(col, 1.0);
}
