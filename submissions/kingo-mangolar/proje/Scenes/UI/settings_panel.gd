
extends PanelContainer

@onready var volume_slider = $VBoxContainer/MasterVolumeSlider
@onready var fullscreen_checkbox = $VBoxContainer/FullscreenCheckBox
@onready var close_button = $VBoxContainer/CloseSettingsButton


func _ready():
	hide()

	close_button.pressed.connect(_on_close_pressed)
	volume_slider.value_changed.connect(_on_volume_changed)
	fullscreen_checkbox.toggled.connect(_on_fullscreen_toggled)

	fullscreen_checkbox.set_pressed_no_signal(
		DisplayServer.window_get_mode() == DisplayServer.WINDOW_MODE_FULLSCREEN
	)

	_on_volume_changed(volume_slider.value)


func _on_settings_button_pressed():
	show()


func _on_close_pressed():
	hide()


func _on_volume_changed(value: float):
	var master_bus = AudioServer.get_bus_index("Master")

	if master_bus != -1:
		AudioServer.set_bus_volume_linear(master_bus, value / 100.0)


func _on_fullscreen_toggled(enabled: bool):
	if enabled:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)
	else:
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
