extends Control
## Yeni oyun ara sahnesi:
## siyah ekran -> video (yavaşça açılır) -> video bitince ekran kararır -> görev yazısı -> oyun (karakter kontrolü).
## ESC ile ara sahne atlanabilir.

const GAME_SCENE_PATH := "res://Scenes/Levels/Game3D.tscn"
const FADE_IN_TIME := 1.0
const FADE_OUT_TIME := 1.2
## Video bittikten sonra son karede bekleme süresi (saniye).
const END_HOLD_TIME := 1.5
## true: Godot editöründen (F5) çalıştırırken ara sahne atlanır, direkt oyuna girer.
## Ara sahneyi test etmek istediğinde false yap. Export edilmiş oyunda her zaman oynar.
const SKIP_IN_EDITOR := false
## Ekran tam siyahken çıkan görev yazısı.
const HINT_TEXT := "ETRAFTAKİ KAĞITLARDA YAZILI İPUÇLARINI TAKİP EDEREK HAZİNEYE ULAŞ."
const HINT_FADE_TIME := 1.0
## Yazının ekranda kalma süresi (saniye).
const HINT_HOLD_TIME := 4.0

@onready var video: VideoStreamPlayer = $AspectRatioContainer/VideoStreamPlayer
@onready var fade: ColorRect = $Fade
@onready var hint: Label = $HintLabel

var _ending := false
var _tween: Tween


func _ready() -> void:
	if SKIP_IN_EDITOR and OS.has_feature("editor"):
		_ending = true
		get_tree().change_scene_to_file.call_deferred(GAME_SCENE_PATH)
		return

	Input.mouse_mode = Input.MOUSE_MODE_HIDDEN
	fade.modulate.a = 1.0 # siyah ekranla başla
	hint.text = HINT_TEXT
	hint.modulate.a = 0.0

	video.finished.connect(_on_video_finished)
	video.play()

	_tween = create_tween()
	_tween.tween_property(fade, "modulate:a", 0.0, FADE_IN_TIME)


func _input(event: InputEvent) -> void:
	if not _ending and event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		_end_cutscene(true)


func _on_video_finished() -> void:
	if _ending:
		return
	await get_tree().create_timer(END_HOLD_TIME).timeout
	_end_cutscene(false)


func _end_cutscene(skipped: bool) -> void:
	if _ending and not skipped:
		return
	_ending = true

	if _tween:
		_tween.kill()
	_tween = create_tween().set_parallel(true)
	_tween.tween_property(fade, "modulate:a", 1.0, FADE_OUT_TIME)
	if skipped:
		_tween.tween_property(video, "volume_db", -40.0, FADE_OUT_TIME)
	await _tween.finished

	video.stop()
	video.hide()

	# Ekran tam siyahken görev yazısı belirir, kalır, kaybolur.
	_tween = create_tween()
	_tween.tween_property(hint, "modulate:a", 1.0, HINT_FADE_TIME)
	_tween.tween_interval(HINT_HOLD_TIME)
	_tween.tween_property(hint, "modulate:a", 0.0, HINT_FADE_TIME)
	await _tween.finished

	get_tree().change_scene_to_file(GAME_SCENE_PATH)
