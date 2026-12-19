extends Node
## Kamera kaydı efekti: analog korku filtresi + REC noktası + kronometre + batarya.
## TEK DOSYA: her şey kodla oluşturulur, sahne (.tscn) veya shader dosyası gerekmez.
## Kullanım: Player3D'nin altına boş bir "Node" ekle, bu script'i ona ata.
## Harita, ışıklar ve diğer hiçbir şeye dokunmaz.

@export_group("Genel")
## Bu scriptin kendi filtresi. Sahnede AnalogFilter olduğu için kapalı.
@export var filter_enabled: bool = false:
	set(value):
		filter_enabled = value
		if _filter_layer:
			_filter_layer.visible = value
## REC / süre / batarya yazılarını aç / kapat.
@export var hud_enabled: bool = true:
	set(value):
		hud_enabled = value
		if _hud_layer:
			_hud_layer.visible = value
## Filtre katmanı. HUD 5'te: 10 = HUD da filtrelenir, 4 = HUD net kalır.
@export var filter_layer: int = 10:
	set(value):
		filter_layer = value
		if _filter_layer:
			_filter_layer.layer = value

## Sahnedeki ESKİ HUD / filtre katmanlarını (CameraHud, CameraFilter)
## oyun çalışırken gizler. Dosyalara ve sahneye dokunmaz, sadece çalışırken kapatır.
@export var hide_old_overlays: bool = true

@export_group("Kamera HUD")
## Batarya kaç dakikada tamamen biter.
@export var battery_minutes: float = 20.0
## REC noktası kaç saniyede bir yanıp söner (yarım periyot).
@export var blink_interval: float = 0.8
## Batarya bu seviyenin altına düşünce kırmızı olur ve yanıp söner (0-1).
@export_range(0.0, 1.0, 0.01) var low_battery_level: float = 0.25
@export var hud_font_size: int = 38

@export_group("Filtre Ayarları")
@export_range(1.0, 16.0, 1.0) var pixel_size: float = 2.0:
	set(value):
		pixel_size = value
		_apply()
@export_range(2, 64, 1) var color_levels: int = 31:
	set(value):
		color_levels = value
		_apply()
@export_range(0.0, 0.3, 0.005) var grain_strength: float = 0.005:
	set(value):
		grain_strength = value
		_apply()
@export_range(0.0, 30.0, 0.5) var grain_speed: float = 0.0:
	set(value):
		grain_speed = value
		_apply()
@export_range(0.0, 1.0, 0.01) var vignette_strength: float = 0.3:
	set(value):
		vignette_strength = value
		_apply()
@export_range(0.0, 0.5, 0.01) var scanline_strength: float = 0.07:
	set(value):
		scanline_strength = value
		_apply()
@export_range(0.0, 8.0, 0.1) var chromatic_aberration: float = 0.3:
	set(value):
		chromatic_aberration = value
		_apply()

const SHADER_CODE := """
shader_type canvas_item;

uniform sampler2D screen_texture : hint_screen_texture, filter_nearest, repeat_disable;

uniform float pixel_size = 2.0;
uniform int color_levels = 31;
uniform float grain_strength = 0.005;
uniform float grain_speed = 0.0;
uniform float vignette_strength = 0.3;
uniform float scanline_strength = 0.07;
uniform float chromatic_aberration = 0.3;

float hash(vec3 p) {
	return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

void fragment() {
	vec2 screen_size = 1.0 / SCREEN_PIXEL_SIZE;

	vec2 block = floor(SCREEN_UV * screen_size / pixel_size);
	vec2 uv = (block * pixel_size + pixel_size * 0.5) / screen_size;

	vec2 shift = vec2(chromatic_aberration / screen_size.x, 0.0);
	vec3 col;
	col.r = texture(screen_texture, uv + shift).r;
	col.g = texture(screen_texture, uv).g;
	col.b = texture(screen_texture, uv - shift).b;

	float levels = float(color_levels - 1);
	col = floor(col * levels + 0.5) / levels;

	col *= 1.0 - scanline_strength * mod(block.y, 2.0);

	float frame = mod(floor(TIME * grain_speed), 256.0);
	float n = hash(vec3(block, frame));
	col += (n - 0.5) * grain_strength;

	float dist = length(SCREEN_UV - 0.5);
	col *= 1.0 - smoothstep(0.3, 0.85, dist) * vignette_strength;

	COLOR = vec4(clamp(col, 0.0, 1.0), 1.0);
}
"""

var _filter_layer: CanvasLayer
var _hud_layer: CanvasLayer
var _material: ShaderMaterial

var _rec_dot: Control
var _time_label: Label
var _percent_label: Label
var _battery: Control
var _segments: Array[ColorRect] = []

var _elapsed: float = 0.0


func _ready() -> void:
	_build_hud()
	_build_filter()
	_apply()
	print("player_camera.gd aktif: REC HUD + filtre kuruldu")
	if hide_old_overlays:
		_hide_old_overlays.call_deferred()


func _hide_old_overlays() -> void:
	var scene := get_tree().current_scene
	if scene == null:
		return
	for old_name in ["CameraHud", "CameraFilter"]:
		var node := scene.find_child(old_name, true, false)
		if node is CanvasLayer:
			(node as CanvasLayer).visible = false


# ---------------------------------------------------------------- FİLTRE

func _build_filter() -> void:
	var shader := Shader.new()
	shader.code = SHADER_CODE

	_material = ShaderMaterial.new()
	_material.shader = shader

	var rect := ColorRect.new()
	rect.material = _material
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rect.set_anchors_preset(Control.PRESET_FULL_RECT)

	_filter_layer = CanvasLayer.new()
	_filter_layer.name = "FilterLayer"
	_filter_layer.layer = filter_layer
	_filter_layer.visible = filter_enabled
	_filter_layer.add_child(rect)
	add_child(_filter_layer)


func _apply() -> void:
	if _material == null:
		return
	_material.set_shader_parameter("pixel_size", pixel_size)
	_material.set_shader_parameter("color_levels", color_levels)
	_material.set_shader_parameter("grain_strength", grain_strength)
	_material.set_shader_parameter("grain_speed", grain_speed)
	_material.set_shader_parameter("vignette_strength", vignette_strength)
	_material.set_shader_parameter("scanline_strength", scanline_strength)
	_material.set_shader_parameter("chromatic_aberration", chromatic_aberration)


# ------------------------------------------------------------------- HUD

func _make_label(text: String, size: int) -> Label:
	var label := Label.new()
	label.text = text
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.add_theme_color_override("font_outline_color", Color.BLACK)
	label.add_theme_constant_override("outline_size", 6)
	label.add_theme_font_size_override("font_size", size)
	return label


func _make_rect(parent: Control, left: float, top: float, right: float, bottom: float,
		color: Color = Color.WHITE) -> ColorRect:
	var r := ColorRect.new()
	r.color = color
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	r.offset_left = left
	r.offset_top = top
	r.offset_right = right
	r.offset_bottom = bottom
	parent.add_child(r)
	return r


func _build_hud() -> void:
	_hud_layer = CanvasLayer.new()
	_hud_layer.name = "CameraHUDLayer"
	_hud_layer.layer = 5
	_hud_layer.visible = hud_enabled
	add_child(_hud_layer)

	var root := Control.new()
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hud_layer.add_child(root)

	# Sol üst: kırmızı nokta + REC
	var top_left := HBoxContainer.new()
	top_left.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_left.add_theme_constant_override("separation", 14)
	top_left.offset_left = 40.0
	top_left.offset_top = 28.0
	top_left.offset_right = 240.0
	top_left.offset_bottom = 78.0
	root.add_child(top_left)

	var dot_style := StyleBoxFlat.new()
	dot_style.bg_color = Color(1.0, 0.1, 0.1)
	dot_style.set_corner_radius_all(14)
	var dot := Panel.new()
	dot.custom_minimum_size = Vector2(28, 28)
	dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	dot.add_theme_stylebox_override("panel", dot_style)
	top_left.add_child(dot)
	_rec_dot = dot

	top_left.add_child(_make_label("REC", hud_font_size))

	# Kronometre
	_time_label = _make_label("00:00:00", 30)
	_time_label.offset_left = 40.0
	_time_label.offset_top = 78.0
	_time_label.offset_right = 260.0
	_time_label.offset_bottom = 118.0
	root.add_child(_time_label)

	# Sağ üst: yüzde
	_percent_label = _make_label("100%", 30)
	_percent_label.anchor_left = 1.0
	_percent_label.anchor_right = 1.0
	_percent_label.offset_left = -240.0
	_percent_label.offset_top = 26.0
	_percent_label.offset_right = -125.0
	_percent_label.offset_bottom = 66.0
	_percent_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	root.add_child(_percent_label)

	# Sağ üst: batarya simgesi
	_battery = Control.new()
	_battery.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_battery.anchor_left = 1.0
	_battery.anchor_right = 1.0
	_battery.offset_left = -115.0
	_battery.offset_top = 32.0
	_battery.offset_right = -40.0
	_battery.offset_bottom = 60.0
	root.add_child(_battery)

	_make_rect(_battery, 0, 0, 60, 28)                          # gövde
	_make_rect(_battery, 3, 3, 57, 25, Color.BLACK)             # iç
	for x in [6.0, 19.0, 32.0, 45.0]:                           # 4 parça
		_segments.append(_make_rect(_battery, x, 6, x + 11.0, 22))
	_make_rect(_battery, 60, 8, 65, 20)                         # uç


func _process(delta: float) -> void:
	if _rec_dot == null:
		return
	_elapsed += delta

	# REC noktası yanıp söner.
	var blink_on := fmod(_elapsed, blink_interval * 2.0) < blink_interval
	# visible yerine şeffaflık: nokta kaybolsa bile yeri kalır, REC yazısı kaymaz.
	_rec_dot.modulate.a = 1.0 if blink_on else 0.0

	# Kronometre (SS:DD:SN).
	var total_seconds := int(_elapsed)
	var hours := floori(total_seconds / 3600.0)
	var minutes := floori((total_seconds % 3600) / 60.0)
	var seconds := total_seconds % 60
	_time_label.text = "%02d:%02d:%02d" % [hours, minutes, seconds]

	# Batarya yavaş yavaş azalır.
	var level := clampf(1.0 - _elapsed / (battery_minutes * 60.0), 0.0, 1.0)
	_percent_label.text = "%d%%" % ceili(level * 100.0)

	var lit := ceili(level * _segments.size())
	var is_low := level <= low_battery_level
	var seg_color := Color(1.0, 0.15, 0.15) if is_low else Color.WHITE
	for i in _segments.size():
		_segments[i].visible = i < lit
		_segments[i].color = seg_color

	# Batarya azsa tüm simge yanıp söner.
	_battery.visible = blink_on or not is_low
