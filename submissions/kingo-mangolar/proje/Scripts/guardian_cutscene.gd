extends Node3D
## Oyuncu sarı mühürde doğru şifreyi girince koruyucu yerden çıkar ve konuşur.
## Kullanım: dungeon_room.tscn içinde DungeonRoom'un altına bir Node3D ekle
## (konumu 0,0,0 kalsın) ve bu script'i ona ata.

## Koruyucu modelin (.glb / .tscn). Boşsa deneme için kırmızı bir kapsül çıkar.
@export var guardian_scene: PackedScene = preload("res://Models/bilge_hayalet_detayli.glb")
@export var trigger_radius: float = 2.0        ## Şifre taşına kaç metre kala yazı çıksın
## Şifre taşının yeri (odanın merkezine göre; z büyüdükçe girişe yaklaşır)
@export var pedestal_position := Vector3(0.0, 0.0, 2.8)
@export var guardian_height: float = 2.5       ## Modelin boyu (metre)
@export var rise_time: float = 3.0             ## Yerden çıkma süresi
@export var camera_distance: float = 6.0
@export var float_height: float = 0.12         ## Yükseldikten sonra havada aşağı yukarı süzülme miktarı (0 = kapalı)
@export var float_time: float = 1.6            ## Bir yukarı çıkış süresi (saniye)
@export var sway_angle: float = 2.5            ## Hafif yana sallanma (derece, 0 = kapalı)

## Üç haneli şifre
@export var password := "751"
@export var line_time: float = 3.5             ## Ses yoksa her altyazının ekranda kalma süresi
@export var line_gap: float = 0.35             ## Ses bittikten sonra bir sonraki satıra kadar bekleme
@export var voice_volume_db: float = 0.0       ## Seslendirme ses seviyesi

const LINES := [
	["Koruyucu", "Üç ev, üç sayı… Demek sırrı çözdün."],
	["Koruyucu", "Mührü uyandıran sensin…"],
	["Levent", "Sen… sen de kimsin?"],
	["Koruyucu", "Bu hazinenin koruyucusuyum."],
	["Levent", "Anlatılanlar doğru mu? Bu hazine gerçekten bereket getiriyor mu?"],
	["Koruyucu", "Doğru. Ona sahip olanın sofrasından bolluk eksilmez."],
	["Koruyucu", "Ama dikkatle dinle. Benden önce bir koruyucu daha vardı."],
	["Koruyucu", "İşlediği bir günah yüzünden görevinden kovuldu."],
	["Levent", "Peki şimdi nerede?"],
	["Koruyucu", "Ormanda. Yüzlerce yıldır bu anı bekliyor."],
	["Koruyucu", "Artık insan değil. Ne merhamet bilir ne de yorulur."],
	["Koruyucu", "Hazine artık senin. Sakın ona yakalanma!"],
]

## LINES ile aynı sırada: her satırın seslendirme dosyası
const VOICES := [
	"res://Audio/Guardian/01_uc_ev.mp3",
	"res://Audio/Guardian/02_muhru.mp3",
	"res://Audio/Guardian/03_sen_kimsin.mp3",
	"res://Audio/Guardian/04_koruyucuyum.mp3",
	"res://Audio/Guardian/05_anlatilanlar.mp3",
	"res://Audio/Guardian/06_dogru.mp3",
	"res://Audio/Guardian/07_ama_dikkat.mp3",
	"res://Audio/Guardian/08_gunah.mp3",
	"res://Audio/Guardian/09_peki_simdi.mp3",
	"res://Audio/Guardian/10_ormanda.mp3",
	"res://Audio/Guardian/11_artik_insan_degil.mp3",
	"res://Audio/Guardian/12_hazine_senin.mp3",
]

@export var car_name := "car_full"            ## Haritadaki kırmızı arabanın düğüm adı
@export var car_distance: float = 4.5          ## Arabaya bu kadar yaklaşınca kaçış başlar
@export var escape_without_treasure := false   ## Sadece test için: koruyucu sahnesi olmadan arabayı dene
const Chaser := preload("res://Scripts/old_guardian_chaser.gd")
const Ending := preload("res://Scripts/ending_sequence.gd")
const END_TEXT := "Levent hazineyle birlikte kaçtı."
const MENU_PATH := "res://Scenes/Levels/main_menu.tscn"

@export var chase_start_distance: float = 14.0 ## Tapınaktan bu kadar uzaklaşınca efektler başlar
@export var heart_rate: float = 1.1            ## Saniyedeki kalp atışı
@export var shake_power: float = 0.012         ## Titreme gücü
@export var fov_pulse: float = 3.0             ## Ekranın büyüyüp küçülme miktarı

@export_group("Eski Koruyucu")
@export var chaser_enabled := true             ## Hazineyi alınca eski koruyucu kovalasın
@export var chaser_scene: PackedScene = preload("res://Scenes/Characters/canavar_chaser.tscn") ## Modeli (.glb / .tscn). Boşsa kırmızı gözlü karanlık kapsül
@export var chaser_speed: float = 5.0          ## Başlangıç hızı (yürüme 4.0, koşma 6.5)
@export var chaser_max_speed: float = 6.2      ## Zamanla hızlanıp çıkabileceği en yüksek hız

@export_group("Hazine Sandığı")
@export var chest_scene: PackedScene = preload("res://Models/treasure_chest.glb") ## Koruyucunun verdiği sandık
@export var chest_scale: float = 1.3           ## Sandığın büyüklüğü
@export var chest_distance: float = 2.2        ## Koruyucunun kaç metre önünden (oyuncu tarafı) çıksın
@export var chest_side_offset: float = 0.9     ## Koruyucunun önünü kapatmasın diye yana kayma
@export var chest_rise_time: float = 2.0       ## Yerden çıkma süresi
@export var chest_open_angle: float = 105.0    ## Kapak açılma açısı (derece)
@export var hold_chest := true                 ## Kaçarken sandığı elinde taşı
@export var hold_position := Vector3(-0.26, -0.3, -0.5) ## Kameraya göre konum (sol alt)
@export var hold_scale: float = 0.28           ## Elde taşırken sandığın büyüklüğü
@export var hold_rotation_y: float = 20.0      ## Elde hafif yana dönük dursun (derece)
@export var hold_bob_multiplier: float = 1.6   ## Fenere göre sallanma çarpanı (ağır olduğu için biraz fazla)

var _chaser: Chaser
var _held: Node3D
var _held_flash: Node3D
var _held_flash_base := Vector3.ZERO
var _held_offset := Vector3.ZERO     # eline gelirken kısa süreli kayma
const FLASH_BASE_DEFAULT := Vector3(0.21589415, -0.17669487, -0.43385202) # Player3D'deki fener konumu
var _chasing := false
var _beat := 0.0
var _chase_cam: Camera3D
var _base_fov := 75.0
var _red: TextureRect
var _has_treasure := false
var _escaping := false
var _fade: ColorRect
var _end_label: Label

var _played := false
var _player: CharacterBody3D = null   # mühre yakınsa dolu
var _typing := false
var _prompt: Label
var _panel: PanelContainer
var _input_box: LineEdit
var _message: Label
var _subtitle: Label
var _subtitle_bg: TextureRect
var _voice: AudioStreamPlayer


func _ready() -> void:
	print("KORUYUCU: script hazır, konum ", global_position)
	var area := Area3D.new()
	var col := CollisionShape3D.new()
	var shape := SphereShape3D.new()
	shape.radius = trigger_radius
	col.shape = shape
	area.add_child(col)
	area.top_level = true # Odanın ölçeği alanı bozmasın
	add_child(area)
	var pedestal := _build_pedestal()
	area.global_position = pedestal.global_position
	area.body_entered.connect(_on_body_entered)
	area.body_exited.connect(_on_body_exited)
	_build_ui()


func _on_body_entered(body: Node3D) -> void:
	if _played or not body is CharacterBody3D:
		return
	_player = body
	_prompt.visible = true


func _on_body_exited(body: Node3D) -> void:
	if body == _player and not _typing:
		_player = null
		_prompt.visible = false


func _input(event: InputEvent) -> void:
	if not (event is InputEventKey and event.pressed and not event.echo):
		return
	if event.physical_keycode != KEY_E or _played or _player == null:
		return
	get_viewport().set_input_as_handled()
	_set_typing(not _typing) # E: aç / vazgeç


func _set_typing(on: bool) -> void:
	_typing = on
	_panel.visible = on
	_prompt.visible = not on
	_freeze(_player, on)
	if on:
		_message.text = "Şifreyi yaz  ([E] vazgeç)"
		_input_box.clear()
		_input_box.grab_focus.call_deferred()


func _on_code_changed(text: String) -> void:
	if text.length() < 3:
		return
	if text != password:
		_message.text = "Mühür kıpırdamadı…  ([E] vazgeç)"
		_input_box.clear()
		return
	_played = true
	_typing = false
	_panel.visible = false
	_prompt.visible = false
	print("KORUYUCU: ara sahne başladı")
	_play_cutscene(_player)


func _freeze(player: CharacterBody3D, on: bool) -> void:
	player.velocity = Vector3.ZERO
	player.set_physics_process(not on)
	player.set_process_unhandled_input(not on)


## Mührün önündeki şifre taşı
func _build_pedestal() -> StaticBody3D:
	var body := StaticBody3D.new()
	body.top_level = true
	add_child(body)
	body.global_position = global_transform * pedestal_position

	var stone := StandardMaterial3D.new()
	stone.albedo_color = Color(0.22, 0.21, 0.19)
	stone.roughness = 1.0
	_add_box(body, Vector3(0.6, 1.2, 0.4), 0.6, stone)

	var glow := StandardMaterial3D.new()
	glow.albedo_color = Color(1.0, 0.65, 0.2)
	glow.emission_enabled = true
	glow.emission = Color(1.0, 0.55, 0.1)
	_add_box(body, Vector3(0.7, 0.08, 0.5), 1.24, glow)

	var shape := BoxShape3D.new()
	shape.size = Vector3(0.7, 1.3, 0.5)
	var col := CollisionShape3D.new()
	col.shape = shape
	col.position.y = 0.65
	body.add_child(col)

	var text := Label3D.new()
	text.text = "? ? ?"
	text.font_size = 64
	text.pixel_size = 0.004
	text.modulate = Color(1.0, 0.8, 0.35)
	text.billboard = BaseMaterial3D.BILLBOARD_FIXED_Y
	text.position.y = 1.55
	body.add_child(text)
	return body


func _add_box(parent: Node3D, size: Vector3, height: float, material: Material) -> void:
	var box := BoxMesh.new()
	box.size = size
	box.material = material
	var mesh := MeshInstance3D.new()
	mesh.mesh = box
	mesh.position.y = height
	parent.add_child(mesh)


func _build_ui() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 20
	add_child(layer)

	# Kenarlardan gelen kırmızılık
	var red := Gradient.new()
	red.offsets = PackedFloat32Array([0.4, 1.0])
	red.colors = PackedColorArray([Color(0.6, 0, 0, 0), Color(0.6, 0, 0, 0.85)])
	var red_texture := GradientTexture2D.new()
	red_texture.gradient = red
	red_texture.fill = GradientTexture2D.FILL_RADIAL
	red_texture.fill_from = Vector2(0.5, 0.5)
	red_texture.fill_to = Vector2(1.0, 0.85)
	_red = TextureRect.new()
	_red.texture = red_texture
	_red.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_red.set_anchors_preset(Control.PRESET_FULL_RECT)
	_red.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_red.visible = false
	layer.add_child(_red)

	_fade = ColorRect.new()
	_fade.color = Color(0, 0, 0, 0)
	_fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_fade)
	_end_label = _make_label(layer, "", 0.45)

	_prompt = _make_label(layer, "[E]  Şifreyi gir", 0.55)
	_prompt.visible = false # sadece mühre yaklaşınca görünsün

	# Altyazı arkaplanı: ekranın alt kısmında yukarı doğru saydamlaşan siyah
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
	gradient.colors = PackedColorArray([Color(0, 0, 0, 0), Color(0, 0, 0, 0.85), Color(0, 0, 0, 0.97)])
	var texture := GradientTexture2D.new()
	texture.gradient = gradient
	texture.fill_to = Vector2(0, 1) # yukarıdan aşağıya
	_subtitle_bg = TextureRect.new()
	_subtitle_bg.texture = texture
	_subtitle_bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_subtitle_bg.anchor_top = 0.68
	_subtitle_bg.anchor_right = 1.0
	_subtitle_bg.anchor_bottom = 1.0
	_subtitle_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_subtitle_bg.visible = false
	layer.add_child(_subtitle_bg)

	_subtitle = _make_label(layer, "", 0.83) # arkaplandan sonra eklenir, üstte görünür

	_voice = AudioStreamPlayer.new()
	_voice.volume_db = voice_volume_db
	add_child(_voice)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(center)
	_panel = PanelContainer.new()
	_panel.visible = false
	center.add_child(_panel)
	var box := VBoxContainer.new()
	_panel.add_child(box)
	_message = Label.new()
	_message.add_theme_font_size_override("font_size", 28)
	box.add_child(_message)
	_input_box = LineEdit.new()
	_input_box.max_length = 3
	_input_box.alignment = HORIZONTAL_ALIGNMENT_CENTER
	_input_box.add_theme_font_size_override("font_size", 48)
	_input_box.text_changed.connect(_on_code_changed)
	box.add_child(_input_box)


func _make_label(layer: CanvasLayer, text: String, height: float) -> Label:
	var label := Label.new()
	label.text = text
	label.visible = text != ""
	label.anchor_right = 1.0
	label.anchor_top = height
	label.anchor_bottom = height
	label.offset_left = 80.0
	label.offset_right = -80.0
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.add_theme_font_size_override("font_size", 32)
	label.add_theme_color_override("font_outline_color", Color.BLACK)
	label.add_theme_constant_override("outline_size", 8)
	layer.add_child(label)
	return label


func _play_cutscene(player: CharacterBody3D) -> void:
	# 1) Oyuncuyu dondur
	_freeze(player, true)

	var floor_pos: Vector3 = global_transform * Vector3(0.0, 0.3, 0.0) # mührün üstü
	var to_player := player.global_position - floor_pos
	to_player.y = 0.0
	to_player = to_player.normalized()

	# 2) Koruyucuyu yerin altında oluştur, yüzü oyuncuya dönük
	var guardian := _make_guardian()
	guardian.top_level = true
	add_child(guardian)
	guardian.global_position = floor_pos + Vector3.DOWN * (guardian_height + 0.2)
	guardian.rotation.y = atan2(to_player.x, to_player.z)

	# 3) Ara sahne kamerası oyuncunun gözünden başlayıp geriye süzülür
	var player_cam := get_viewport().get_camera_3d()
	var cam := Camera3D.new()
	cam.top_level = true
	add_child(cam)
	cam.global_transform = player_cam.global_transform
	cam.make_current()

	var cam_pos := floor_pos + to_player * camera_distance + Vector3.UP * 1.8
	var look_at_pos := floor_pos + Vector3.UP * guardian_height * 0.6
	var target := Transform3D(Basis.IDENTITY, cam_pos).looking_at(look_at_pos)

	var tween := create_tween()
	tween.tween_property(cam, "global_transform", target, 1.5).set_trans(Tween.TRANS_SINE)
	tween.tween_property(guardian, "global_position", floor_pos, rise_time).set_trans(Tween.TRANS_SINE)
	await tween.finished
	_start_floating(guardian, floor_pos.y)

	# Konuşma
	_subtitle.visible = true
	_subtitle_bg.visible = true
	_subtitle_bg.modulate.a = 0.0
	create_tween().tween_property(_subtitle_bg, "modulate:a", 1.0, 0.5)
	for i in LINES.size():
		var line: Array = LINES[i]
		# Koruyucu altın sarısı, Levent beyaz
		var color := Color(1.0, 0.8, 0.35) if line[0] == "Koruyucu" else Color.WHITE
		_subtitle.add_theme_color_override("font_color", color)
		_subtitle.text = "%s: %s" % line
		var stream := load(VOICES[i]) as AudioStream if i < VOICES.size() else null
		if stream:
			_voice.stream = stream
			_voice.play()
			await _voice.finished
			await get_tree().create_timer(line_gap, false).timeout
		else:
			await get_tree().create_timer(line_time, false).timeout
	_subtitle.visible = false
	_subtitle_bg.visible = false

	# Koruyucu hazineyi verir: sandık yerden çıkar, açılır, oyuncuya gelir
	await _give_treasure(floor_pos, to_player, cam)

	# 4) Kontrolü oyuncuya geri ver
	player_cam.make_current()
	cam.queue_free()
	_attach_held_chest(player_cam)
	_freeze(player, false)
	_has_treasure = true
	_show_message("Arabaya kaç!", 4.0)


## Koruyucunun çıktığı yerden hazine sandığı yükselir, kapağı açılır ve oyuncuya uzanır.
func _give_treasure(floor_pos: Vector3, to_player: Vector3, cam: Camera3D) -> void:
	if chest_scene == null:
		return
	var right := Vector3.UP.cross(to_player)
	var chest_pos := floor_pos + to_player * chest_distance + right * chest_side_offset

	var chest := chest_scene.instantiate() as Node3D
	chest.top_level = true
	add_child(chest)
	chest.scale = Vector3.ONE * chest_scale
	var look := cam.global_position - chest_pos
	chest.rotation.y = atan2(look.x, look.z) # ön yüzü kameraya baksın
	chest.global_position = chest_pos + Vector3.DOWN * (0.7 * chest_scale) # yerin altında başla

	# Altın rengi ışık (sandık açılınca parlar)
	var glow := OmniLight3D.new()
	glow.top_level = true
	glow.light_color = Color(1.0, 0.8, 0.35)
	glow.light_energy = 0.0
	glow.omni_range = 7.0
	add_child(glow)
	glow.global_position = chest_pos + Vector3.UP * (0.8 * chest_scale)

	# 1) Yerden çıkar
	var rise := create_tween()
	rise.tween_property(chest, "global_position", chest_pos, chest_rise_time) \
			.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	rise.parallel().tween_property(glow, "light_energy", 1.5, chest_rise_time)
	await rise.finished
	await get_tree().create_timer(0.4, false).timeout

	# 2) Kapak açılır (menteşe sandığın arkasında)
	var lid := chest.find_child("Lid", true, false) as Node3D
	var open := create_tween()
	open.tween_property(glow, "light_energy", 4.0, 1.2)
	if lid:
		open.parallel().tween_property(lid, "rotation_degrees:x", -chest_open_angle, 1.2) \
				.set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	await open.finished
	await get_tree().create_timer(1.2, false).timeout

	# 3) Koruyucu hazineyi uzatır: sandık oyuncuya doğru süzülür, parlama olur
	var to_cam := (cam.global_position - chest.global_position).normalized()
	var give_pos := cam.global_position - to_cam * 0.5 + Vector3.DOWN * 0.35
	var give := create_tween()
	give.tween_property(chest, "global_position", give_pos, 1.0) \
			.set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN)
	give.parallel().tween_property(chest, "scale", Vector3.ONE * 0.2, 1.0) \
			.set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN)
	give.parallel().tween_property(glow, "light_energy", 8.0, 1.0)
	await give.finished

	chest.queue_free()
	glow.queue_free()
	_fade.color = Color(1.0, 0.85, 0.45, 0.8) # altın rengi parlama
	create_tween().tween_property(_fade, "color:a", 0.0, 0.8)
	_end_label.text = "Hazineyi aldın!"
	_end_label.visible = true
	await get_tree().create_timer(1.8, false).timeout
	_end_label.visible = false
	_fade.color = Color(0, 0, 0, 0) # karartma rengini eski haline getir


## Sandığı oyuncunun kamerasına (sol alta) bağlar; yürürken feneri sallayan
## hareketi aynen kopyalayarak sallanır.
func _attach_held_chest(player_cam: Camera3D) -> void:
	if not hold_chest or chest_scene == null:
		return
	_held = chest_scene.instantiate() as Node3D
	player_cam.add_child(_held)
	_held.scale = Vector3.ONE * hold_scale
	_held.rotation_degrees.y = hold_rotation_y
	# Etrafa saçılmış sikke ve eşyalar elde taşınırken görünmesin
	for part_name in ["Coins", "Props"]:
		var part := _held.find_child(part_name, true, false) as Node3D
		if part:
			part.visible = false
	var glow := OmniLight3D.new()
	glow.light_color = Color(1.0, 0.8, 0.35)
	glow.light_energy = 0.6
	glow.omni_range = 2.0
	glow.position = Vector3(0.0, 1.2, 0.8)
	_held.add_child(glow)

	_held_flash = player_cam.get_node_or_null("Flaslight") as Node3D
	_held_flash_base = FLASH_BASE_DEFAULT
	var player := player_cam.get_parent().get_parent()
	if player and _held_flash:
		var base = player.get("_flashlight_base_position")
		if base is Vector3 and base != Vector3.ZERO:
			_held_flash_base = base

	# Elinin altından yukarı doğru gelsin
	_held_offset = Vector3(0.12, -0.3, 0.2)
	create_tween().tween_property(self, "_held_offset", Vector3.ZERO, 0.6) \
			.set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	_update_held_chest()


func _update_held_chest() -> void:
	if not is_instance_valid(_held):
		return
	var sway := Vector3.ZERO
	if is_instance_valid(_held_flash):
		sway = (_held_flash.position - _held_flash_base) * hold_bob_multiplier
	_held.position = hold_position + _held_offset + sway
	_held.rotation_degrees.z = -sway.x * 120.0 # yana sallanırken hafif yatsın


## Koruyucu yerden çıktıktan sonra havada hafifçe süzülür ve sallanır.
func _start_floating(guardian: Node3D, base_y: float) -> void:
	if float_height > 0.0:
		var bob := guardian.create_tween().set_loops() # koruyucu silinince tween de biter
		bob.tween_property(guardian, "global_position:y", base_y + float_height, float_time) \
				.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		bob.tween_property(guardian, "global_position:y", base_y, float_time) \
				.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	if sway_angle > 0.0:
		var sway := guardian.create_tween().set_loops()
		var a := deg_to_rad(sway_angle)
		sway.tween_property(guardian, "rotation:z", a, float_time * 1.7) \
				.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		sway.tween_property(guardian, "rotation:z", -a, float_time * 1.7) \
				.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)


func _show_message(text: String, seconds: float) -> void:
	_end_label.text = text
	_end_label.visible = true
	await get_tree().create_timer(seconds, false).timeout
	if not _escaping:
		_end_label.visible = false


# ------------------------------------------------------------ ARABAYLA KAÇIŞ

func _physics_process(_delta: float) -> void:
	if _escaping or not (_has_treasure or escape_without_treasure):
		return
	var car := get_tree().current_scene.find_child(car_name, true, false) as Node3D
	var camera := get_viewport().get_camera_3d()
	if car == null or camera == null:
		return
	var player := camera.get_parent().get_parent() as CharacterBody3D # Camera3D -> Head -> Player3D
	if player == null:
		return
	var offset := player.global_position - car.global_position
	if Vector2(offset.x, offset.z).length() < car_distance:
		_escape(player, car)


# ------------------------------------------------------------ KOVALAMA EFEKTLERİ

func _process(delta: float) -> void:
	_update_held_chest()
	if _escaping or not (_has_treasure or escape_without_treasure):
		return
	if not _chasing:
		var camera := get_viewport().get_camera_3d()
		if camera and camera.global_position.distance_to(global_position) > chase_start_distance:
			_chasing = true
			_chase_cam = camera
			_base_fov = camera.fov
			_red.visible = true
			_spawn_chaser(camera)
			_set_chase_music(true)
		return

	# Koruyucu yaklaştıkça kalp hızlanır
	var rate := heart_rate
	if is_instance_valid(_chaser):
		var d := _chaser.global_position.distance_to(_chase_cam.global_position)
		rate *= lerpf(1.8, 1.0, clampf((d - 4.0) / 20.0, 0.0, 1.0))
	_beat = fmod(_beat + delta * rate, 1.0)
	# Kalp atışı: güçlü bir "güm", hemen ardından zayıf bir "güm"
	var pulse := exp(-pow((_beat - 0.1) * 14.0, 2)) + 0.6 * exp(-pow((_beat - 0.35) * 14.0, 2))
	_red.modulate.a = 0.2 + 0.4 * pulse
	_chase_cam.fov = _base_fov - fov_pulse * pulse
	var shake := shake_power * (0.15 + pulse)
	_chase_cam.h_offset = randf_range(-shake, shake)
	_chase_cam.v_offset = randf_range(-shake, shake)


## Game3D sahnesindeki BackgroundMusic düğümünün parçasını değiştirir.
func _set_chase_music(on: bool) -> void:
	var music := get_tree().current_scene.find_child("BackgroundMusic", true, false)
	if music == null or not music.has_method("play_chase"):
		return
	if on:
		music.play_chase()
	else:
		music.play_forest()


func _spawn_chaser(camera: Camera3D) -> void:
	if not chaser_enabled:
		return
	var player := camera.get_parent().get_parent() as CharacterBody3D # Camera3D -> Head -> Player3D
	if player == null:
		return
	_chaser = Chaser.new()
	_chaser.speed = chaser_speed
	_chaser.max_speed = chaser_max_speed
	_chaser.model_scene = chaser_scene
	get_tree().current_scene.add_child(_chaser)
	_chaser.setup(player, global_position)
	_chaser.caught.connect(_on_caught.bind(player))


## Eski koruyucu yetişti: ekran kararır, sahne baştan başlar.
func _on_caught(player: CharacterBody3D) -> void:
	if _escaping:
		return
	_escaping = true # efektler ve araba kontrolü dursun
	_stop_chase()
	_freeze(player, true)
	_end_label.visible = false
	var tween := create_tween()
	tween.tween_property(_fade, "color:a", 1.0, 0.5)
	await tween.finished
	_end_label.text = "Eski koruyucu seni yakaladı…"
	_end_label.visible = true
	await get_tree().create_timer(3.0, false).timeout
	get_tree().reload_current_scene()


func _stop_chase(restore_forest := true) -> void:
	if not _chasing:
		return
	_chasing = false
	if restore_forest:
		_set_chase_music(false)
	_red.visible = false
	if is_instance_valid(_chaser):
		_chaser.queue_free()
	_chaser = null
	_chase_cam.fov = _base_fov
	_chase_cam.h_offset = 0.0
	_chase_cam.v_offset = 0.0


func _escape(player: CharacterBody3D, car: Node3D) -> void:
	_stop_chase(false) # orman müziğine dönme
	var music := get_tree().current_scene.find_child("BackgroundMusic", true, false)
	if music and music.has_method("fade_out"):
		music.fade_out()
	_escaping = true
	_end_label.visible = false
	_freeze(player, true)

	# 1) Ekran kararır
	var tween := create_tween()
	tween.tween_property(_fade, "color:a", 1.0, 1.2)
	await tween.finished

	# 2) Karanlıkta kamerayı arabanın arkasına, yanına koy
	player.visible = false
	var start := car.global_position
	var forward := Vector3.FORWARD # arabanın burnu -Z yönünde; ters giderse Vector3.BACK yap
	var cam := Camera3D.new()
	cam.top_level = true
	add_child(cam)
	cam.global_position = start - forward * 8.0 + Vector3(4.0, 3.0, 0.0)
	cam.look_at(start + Vector3.UP)
	cam.make_current()
	var light := OmniLight3D.new() # gece araba görünsün
	light.omni_range = 14.0
	light.light_energy = 2.0
	light.position = Vector3(2.0, 2.0, 0.0)
	cam.add_child(light)
	light.top_level = true
	light.global_position = start + Vector3(3.0, 3.0, 2.0)

	# 3) Ekran açılır, araba hızlanarak uzaklaşır
	tween = create_tween()
	tween.tween_property(_fade, "color:a", 0.0, 1.0)
	tween.tween_interval(0.5)
	tween.tween_property(car, "global_position", start + forward * 35.0, 5.0) \
			.set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	for wheel in car.find_children("Wheel_*", "Node3D", true, false):
		tween.parallel().tween_property(wheel, "rotation:x", -60.0, 5.0) \
				.set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	tween.parallel().tween_property(light, "global_position", light.global_position + forward * 35.0, 5.0) \
			.set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	tween.parallel().tween_property(_fade, "color:a", 1.0, 1.5).set_delay(3.5)
	await tween.finished

	# 4) Oyun sonu: siyah ekranda anlatıcı yazıları, sonra jenerik, sonra ana menü
	_end_label.visible = false
	var ending := Ending.new()
	get_tree().current_scene.add_child(ending)
	await ending.finished
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	get_tree().change_scene_to_file(MENU_PATH)


func _make_guardian() -> Node3D:
	if guardian_scene:
		return guardian_scene.instantiate()

	# Deneme koruyucusu: ayakları 0 noktasında olan kırmızı kapsül
	var root := Node3D.new()
	var mesh := MeshInstance3D.new()
	var capsule := CapsuleMesh.new()
	capsule.height = guardian_height
	capsule.radius = 0.6
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.6, 0.05, 0.02)
	mat.emission_enabled = true
	mat.emission = Color(0.5, 0.1, 0.0)
	capsule.material = mat
	mesh.mesh = capsule
	mesh.position.y = guardian_height / 2.0
	root.add_child(mesh)
	return root
