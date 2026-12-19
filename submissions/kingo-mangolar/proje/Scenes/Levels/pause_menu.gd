extends CanvasLayer
## ESC menüsü: Devam Et / Ayarlar / Ana Menü / Oyundan Çık.
## ESC ile açılır-kapanır. Ayarlar açıkken ESC ayarları kapatıp menüye döner.

const MAIN_MENU_PATH := "res://Scenes/Levels/main_menu.tscn"
const SETTINGS_SCENE := preload("res://Scenes/Settings.tscn")

@onready var pause_ui: Control = $PauseUI

var is_paused := false
var settings_instance: Control = null


func _ready() -> void:
	# Oyun durunca bu menü çalışmaya devam etmeli.
	process_mode = Node.PROCESS_MODE_ALWAYS
	pause_ui.hide()


func _input(event: InputEvent) -> void:
	if not event.is_action_pressed("ui_cancel") or event.is_echo():
		return
	get_viewport().set_input_as_handled()

	if settings_instance:
		close_settings()
	else:
		toggle_pause()


func toggle_pause() -> void:
	is_paused = not is_paused
	get_tree().paused = is_paused
	pause_ui.visible = is_paused
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if is_paused else Input.MOUSE_MODE_CAPTURED


func _resume() -> void:
	is_paused = false
	get_tree().paused = false
	pause_ui.hide()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _on_continue_button_pressed() -> void:
	_resume()


func _on_settings_button_pressed() -> void:
	settings_instance = SETTINGS_SCENE.instantiate()
	settings_instance.process_mode = Node.PROCESS_MODE_ALWAYS
	add_child(settings_instance)
	pause_ui.hide()


## Settings.tscn "GERİ DÖN" butonuna basılınca bunu çağırır.
func close_settings() -> void:
	if settings_instance:
		settings_instance.queue_free()
		settings_instance = null
	pause_ui.show()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


func _on_main_menu_button_pressed() -> void:
	get_tree().paused = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	get_tree().change_scene_to_file(MAIN_MENU_PATH)


func _on_quit_game_button_pressed() -> void:
	get_tree().paused = false
	get_tree().quit()
