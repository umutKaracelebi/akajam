extends Node

var fener_acik := true

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("fener"):
		var isik = get_parent().find_child("SpotLight3D", true, false)
		if isik == null:
			print("SpotLight3D bulunamadı!")
			return
		fener_acik = !fener_acik
		isik.visible = fener_acik
		get_tree().call_group("fener_ikon", "fener_durumu", fener_acik)
