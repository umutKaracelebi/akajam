
extends Control

@onready var master_slider = $Panel/VBoxContainer/MasterSlider
@onready var music_slider = $Panel/VBoxContainer/MusicSlider
@onready var fullscreen_button = $"Panel/VBoxContainer/TAM EKRAN"


func _ready():
	master_slider.min_value = 0
	master_slider.max_value = 100
	master_slider.value = _bus_percent("Master")

	music_slider.min_value = 0
	music_slider.max_value = 100
	music_slider.value = _bus_percent("Music")

	# Menü açılınca tam ekran düğmesi gerçek duruma uysun.
	fullscreen_button.set_pressed_no_signal(
		DisplayServer.window_get_mode() == DisplayServer.WINDOW_MODE_FULLSCREEN
	)


## Bir ses kanalının mevcut seviyesini 0-100 olarak verir (slider'lar doğru yerden başlasın).
func _bus_percent(bus_name: String) -> float:
	var bus := AudioServer.get_bus_index(bus_name)
	if bus == -1:
		return 80.0
	return AudioServer.get_bus_volume_linear(bus) * 100.0


func _on_master_slider_value_changed(value):
	var bus = AudioServer.get_bus_index("Master")

	if bus != -1:
		AudioServer.set_bus_volume_linear(bus, value / 100.0)


func _on_music_slider_value_changed(value):
	var bus = AudioServer.get_bus_index("Music")

	if bus != -1:
		AudioServer.set_bus_volume_linear(bus, value / 100.0)


func _on_fullscreen_button_toggled(toggled_on):
	if toggled_on:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)
	else:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)


func _on_back_button_pressed():
	var parent_node = get_parent()

	if parent_node.has_method("close_settings"):
		parent_node.close_settings()
	else:
		queue_free()
