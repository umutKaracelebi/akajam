extends Control

const GAME_SCENE_PATH := "res://Scenes/Levels/intro_cutscene.tscn" # ara sahne bitince Game3D açılır

func _on_new_game_button_pressed() -> void:
	get_tree().change_scene_to_file(GAME_SCENE_PATH)


func _on_exit_button_pressed():
	get_tree().quit()

var settings_instance

func _on_settings_button_pressed():
	var settings_scene = preload("res://Scenes/Settings.tscn")
	settings_instance = settings_scene.instantiate()

	settings_instance.process_mode = Node.PROCESS_MODE_ALWAYS

	add_child(settings_instance)

func close_settings():
	if settings_instance:
		settings_instance.queue_free()
		settings_instance = null
