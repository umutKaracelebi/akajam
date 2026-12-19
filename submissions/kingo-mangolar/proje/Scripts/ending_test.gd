extends Node
## Sadece test için: oyun sonunu (anlatıcı yazıları + jenerik) tek başına oynatır.
## Bu sahneyi açıp F6'ya bas. Bitince oyun kapanır.

func _ready() -> void:
	var ending := preload("res://Scripts/ending_sequence.gd").new()
	add_child(ending)
	await ending.finished
	get_tree().quit()
