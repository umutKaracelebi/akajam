extends CanvasLayer
## Oyun sonu: siyah ekranda anlatıcı yazıları, son cümle, sonra aşağıdan
## yukarı kayan jenerik. Bitince "finished" sinyali gönderir.
## guardian_cutscene.gd arabayla kaçış bitince bunu kendisi oluşturur,
## sahneye elle eklemen gerekmez.

signal finished

## Anlatıcı metni: her satır ayrı bir ekran olarak çıkar.
const STORY: Array[String] = [
	"Levent, hazineyle birlikte ormandan kurtulmayı başardı.",
	"Fakat kasabaya döndüğünde hiçbir şey eskisi gibi olmayacaktı.",
	"Günler geçti. Levent atölyeye dönmedi.\nOnu tanıyanlar önce bekledi, sonra meraklanmaya başladı.",
	"Sonunda evine gittiler. Ancak ev de bomboştu.\nSanki Levent orada hiç yaşamamış gibiydi.",
	"Ne atölyeye döndü, ne de bir daha görüldü.",
	"Levent'in ve hazinenin sırrı, Lübbey'le birlikte kayboldu.",
]
const FINAL_LINE := "Bazı yaşamların nasıl son bulduğunu kimse bilmez."

const TITLE := "LÜBBEY"
const SUBTITLE := "SON HAZİNE"
## [görev, isim]
const CREDITS: Array = [
	["Ana Geliştirici", "İhsan Çiftçi"],
	["Harita Tasarımcısı", "Paşa Ali Koçak"],
	["Karakter ve Görsel Tasarım", "Ali Erdur"],
	["Hikaye ve Bölüm Tasarımı", "Eymen Akar"],
	["Ses Arayüz ve Test", "Yiğit Ege Öztürk"],
]
const JAM := "AKAJAM2026"
const THANKS := "OYNADIĞINIZ İÇİN TEŞEKKÜR EDERİZ..."

const GOLD := Color(1.0, 0.8, 0.35)

@export var fade_time: float = 1.4             ## Yazının belirip kaybolma süresi
@export var gap_time: float = 0.8              ## Yazılar arası siyah bekleme
@export var reading_speed: float = 14.0        ## Saniyede okunan harf (bekleme süresi buna göre)
@export var min_hold: float = 3.0              ## Bir yazının ekranda en az kalma süresi
@export var final_hold: float = 5.0            ## Son cümlenin ekranda kalma süresi
@export var credits_speed: float = 70.0        ## Jenerik kayma hızı (piksel/saniye, 1080p'ye göre)
@export var thanks_hold: float = 4.0           ## Teşekkür yazısı ortada kaç saniye dursun

var _scale := 1.0
var _skip := false
var _story_label: Label
var _credits: Control
var _hint: Label


func _ready() -> void:
	layer = 40
	process_mode = Node.PROCESS_MODE_ALWAYS
	Input.mouse_mode = Input.MOUSE_MODE_HIDDEN
	_scale = clampf(get_viewport().get_visible_rect().size.y / 1080.0, 0.6, 2.0)
	_build_ui()
	_run()


func _input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_accept"):
		_skip = true
		get_viewport().set_input_as_handled()


func _build_ui() -> void:
	var bg := ColorRect.new()
	bg.color = Color.BLACK
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)

	_story_label = _make_label("", 36, Color(0.92, 0.9, 0.85))
	_story_label.set_anchors_preset(Control.PRESET_FULL_RECT)
	_story_label.anchor_left = 0.15
	_story_label.anchor_right = 0.85
	_story_label.offset_left = 0.0
	_story_label.offset_right = 0.0
	_story_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_story_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_story_label.modulate.a = 0.0
	add_child(_story_label)

	_credits = Control.new()
	_credits.set_anchors_preset(Control.PRESET_FULL_RECT)
	_credits.clip_contents = true
	_credits.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_credits.visible = false
	add_child(_credits)

	_hint = _make_label("Geçmek için Boşluk / Enter", 18, Color(1, 1, 1, 0.3))
	_hint.anchor_left = 0.0
	_hint.anchor_right = 1.0
	_hint.anchor_top = 1.0
	_hint.anchor_bottom = 1.0
	_hint.offset_top = -48.0 * _scale
	_hint.offset_bottom = -16.0 * _scale
	_hint.offset_right = -24.0 * _scale
	_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	add_child(_hint)


func _make_label(text: String, size: int, color: Color) -> Label:
	var label := Label.new()
	label.text = text
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.add_theme_font_size_override("font_size", int(size * _scale))
	label.add_theme_color_override("font_color", color)
	label.add_theme_color_override("font_outline_color", Color.BLACK)
	label.add_theme_constant_override("outline_size", int(6 * _scale))
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


## Boşluk/Enter'a basılırsa bekleme erken biter.
func _wait(seconds: float) -> void:
	var t := 0.0
	while t < seconds and not _skip:
		await get_tree().process_frame
		t += get_process_delta_time()
	_skip = false


func _show_text(text: String, hold: float, color: Color) -> void:
	_story_label.text = text
	_story_label.add_theme_color_override("font_color", color)
	var tween := create_tween()
	tween.tween_property(_story_label, "modulate:a", 1.0, fade_time)
	await tween.finished
	await _wait(hold)
	tween = create_tween()
	tween.tween_property(_story_label, "modulate:a", 0.0, fade_time)
	await tween.finished
	await _wait(gap_time)


func _run() -> void:
	await _wait(1.0) # karanlıkta kısa sessizlik
	for line in STORY:
		await _show_text(line, maxf(min_hold, line.length() / reading_speed), Color(0.92, 0.9, 0.85))
	await _wait(0.8)
	_story_label.add_theme_font_size_override("font_size", int(42 * _scale))
	await _show_text(FINAL_LINE, final_hold, GOLD)
	await _wait(1.5)

	await _roll_credits()

	# Her şey yavaşça kararır
	var out := create_tween()
	out.tween_property(_credits, "modulate:a", 0.0, 2.0)
	await out.finished
	await _wait(0.8)
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	finished.emit()


func _roll_credits() -> void:
	_set_credits_music()
	var width := get_viewport().get_visible_rect().size.x
	var height := get_viewport().get_visible_rect().size.y

	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", int(8 * _scale))
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_credits.add_child(box)

	box.add_child(_make_label(TITLE, 110, GOLD))
	box.add_child(_make_label(SUBTITLE, 52, Color.WHITE))
	box.add_child(_spacer(170))
	for entry in CREDITS:
		box.add_child(_make_label(entry[0], 26, Color(GOLD, 0.8)))
		box.add_child(_make_label(entry[1], 46, Color.WHITE))
		box.add_child(_spacer(60))
	box.add_child(_spacer(70))
	box.add_child(_make_label(JAM, 44, GOLD))
	box.add_child(_spacer(200))
	var thanks := _make_label(THANKS, 38, Color.WHITE)
	box.add_child(thanks)

	# Kutu ekranın altında başlar (görünmez), yerleşim hesaplansın diye önce görünür yap
	box.position = Vector2(0.0, height)
	_credits.visible = true
	await get_tree().process_frame
	await get_tree().process_frame
	var content_height := box.get_combined_minimum_size().y
	box.size = Vector2(width, content_height)

	# Teşekkür yazısı (en son satır) ekranın ortasına gelince dursun
	var thanks_center := content_height - thanks.get_combined_minimum_size().y * 0.5
	var end_y := height * 0.5 - thanks_center

	var duration := (height - end_y) / (credits_speed * _scale)
	var scroll := create_tween()
	scroll.tween_property(box, "position:y", end_y, duration)
	while scroll.is_running() and not _skip:
		await get_tree().process_frame
	if _skip:
		scroll.kill()
		_skip = false
		box.position.y = end_y
	await _wait(thanks_hold)


func _spacer(pixels: float) -> Control:
	var spacer := Control.new()
	spacer.custom_minimum_size = Vector2(0.0, pixels * _scale)
	spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return spacer


## Jenerik boyunca orman ambiyansı geri gelsin.
func _set_credits_music() -> void:
	var music := get_tree().current_scene.find_child("BackgroundMusic", true, false)
	if music and music.has_method("play_forest"):
		music.play_forest()
