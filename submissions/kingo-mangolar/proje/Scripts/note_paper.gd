extends StaticBody3D
## Ağaca / eve yapışık okunabilir kağıt.
## Kullanım: Scenes/note.tscn dosyasını haritaya ekle (Instance Child Scene),
## kağıdı istediğin yere koy, MAVİ OK (+Z) dışarı, yani oyuncunun göreceği tarafa baksın.
## Sağdaki Inspector'dan "Note Title" ve "Note Text" alanlarını doldur.
## Oyuncuya, haritaya veya başka bir dosyaya dokunmaz.

## Kağıdın üstünde / okuma ekranının başında görünen başlık.
@export var note_title: String = "Not"
## Kağıdın yazısı.
@export_multiline var note_text: String = "Buraya yazını yaz..."
## Kağıdın boyutu (metre): genişlik, yükseklik.
@export var paper_size: Vector2 = Vector2(0.3, 0.4)
@export var paper_color: Color = Color(0.9, 0.84, 0.66)
## Kağıt duvara/ağaca biraz eğri yapışmış gibi dursun (derece, 0 = düz).
@export_range(0.0, 15.0, 0.5) var random_tilt: float = 4.0

const INTERACTOR_SCRIPT := preload("res://Scripts/note_interactor.gd")

var _mesh: MeshInstance3D
var _material: StandardMaterial3D


func _ready() -> void:
	add_to_group("note_paper")
	_build_visual()
	_build_collision()
	_ensure_interactor.call_deferred()


func _build_visual() -> void:
	# Yazı çizgili basit bir kağıt dokusu üretir (dış dosya gerekmez).
	var img := Image.create(64, 96, false, Image.FORMAT_RGB8)
	img.fill(paper_color)
	var ink := paper_color.darkened(0.55)
	var rng := RandomNumberGenerator.new()
	rng.seed = hash(note_text) + 1
	for y in range(14, 88, 8):
		var end_x := 56 - rng.randi_range(0, 18)
		for x in range(8, end_x):
			img.set_pixel(x, y, ink)
	var tex := ImageTexture.create_from_image(img)

	_material = StandardMaterial3D.new()
	_material.albedo_texture = tex
	_material.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	_material.roughness = 1.0
	_material.emission_enabled = true
	_material.emission_texture = tex
	_material.emission = Color.WHITE
	_material.emission_energy_multiplier = 0.0

	var quad := QuadMesh.new()
	quad.size = paper_size

	_mesh = MeshInstance3D.new()
	_mesh.name = "Paper"
	_mesh.mesh = quad
	_mesh.material_override = _material
	_mesh.position = Vector3(0.0, 0.0, 0.01)
	_mesh.rotation.z = deg_to_rad(randf_range(-random_tilt, random_tilt))
	add_child(_mesh)


func _build_collision() -> void:
	var shape := BoxShape3D.new()
	shape.size = Vector3(paper_size.x, paper_size.y, 0.08)
	var col := CollisionShape3D.new()
	col.name = "PaperCollision"
	col.shape = shape
	col.position = Vector3(0.0, 0.0, 0.02)
	add_child(col)


## Bakılırken kağıt hafifçe parlar.
func set_highlight(on: bool) -> void:
	if _material:
		_material.emission_energy_multiplier = 0.45 if on else 0.0


func _ensure_interactor() -> void:
	if get_tree().get_first_node_in_group("note_interactor") != null:
		return
	var interactor := Node.new()
	interactor.name = "NoteInteractor"
	interactor.set_script(INTERACTOR_SCRIPT)
	var host: Node = get_tree().current_scene
	if host == null:
		host = get_tree().root
	host.add_child(interactor)
