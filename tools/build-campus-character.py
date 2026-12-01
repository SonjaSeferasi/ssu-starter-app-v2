"""Author the first campus character in Blender and export the editable source and GLB."""
from pathlib import Path
import math
import sys
import bpy

OUT = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
pieces = []

for index, name in enumerate(("Cream knit", "Green campus"), 1):
    path = OUT / f"reference-{index}.png"
    if path.exists():
        ref = bpy.data.objects.new(name + " front reference", None)
        ref.empty_display_type = "IMAGE"
        ref.data = bpy.data.images.load(str(path))
        ref.data.pack()
        ref.empty_display_size = 1.75
        ref.rotation_euler = (math.pi / 2, 0, 0)
        ref.location = ((index * 2 - 3) * .7, .25, .88)
        bpy.context.collection.objects.link(ref)

def proportion(z):
    # The reference has its crotch at roughly mid-height, with a longer leg.
    if z < .12:
        return z
    if z < .755:
        return .12 + (z - .12) * 1.18
    if z < 1.43:
        return .8693 + (z - .755) * .85
    return 1.44305 + (z - 1.43)


def paint(name, color, detail=0.05, roughness=.8, fold_shade=.01):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = roughness
    # Bake the painted color variation into an embedded atlas.
    from array import array
    atlas = bpy.data.images.new(name + " paint", width=1024, height=1024, alpha=False)
    # The repeated brush strokes are low amplitude so the material can be recolored.
    pixels = array("f")
    xs = [math.sin(x * .039) * .37 + math.sin(x * .137) * .13 for x in range(1024)]
    for y in range(1024):
        row = math.sin(y * .052) * .28 + math.sin(y * .173) * .12
        shade = 1 + detail * row - fold_shade * math.exp(-((y / 1024 - .11) / .18) ** 2)
        for wave in xs:
            value = shade + detail * wave
            pixels.extend((*[min(1, c * value) for c in color], 1))
    atlas.pixels.foreach_set(pixels)
    atlas.pack()
    image = nodes.new("ShaderNodeTexImage")
    image.image = atlas
    mat.node_tree.links.new(image.outputs["Color"], shader.inputs["Base Color"])
    return mat

skin = paint("Skin", (.87,.72,.62), fold_shade=.13)
top = paint("Hoodie", (.85,.85,.85), .055, .91, .1)
cream = paint("Cardigan", (.93,.89,.8), .075, .92, .08)
tee = paint("T-shirt", (.97,.96,.93), .035, .79)
buttons = paint("Buttons", (.36,.21,.11), .14, .51)
strings = paint("Drawstrings", (.33,.39,.35), .09, .9)
crew = paint("Crewneck", (.94,.94,.94), .13, .91, .08)
jacket = paint("Jacket", (.91,.91,.92), .09, .76, .1)
scarf = paint("Scarf", (.94,.93,.92), .13, .89, .09)
chinos = paint("Chinos", (.91,.9,.88), .06, .91)
denim = paint("Denim", (.82,.83,.85), .07)
hair = paint("Hair", (.76,.72,.69), .29, .64, .09)
shoe = paint("Shoes", (.9,.88,.84), roughness=.49)
sole = paint("Rubber sole", (.83,.83,.8), .045, .68)
laces = paint("Cotton laces", (.97,.96,.92), .035, .85)
accent = paint("Details", (.15,.17,.18))
mouth = paint("Lips", (.64,.26,.22))
eye = paint("Eye whites", (.91,.9,.84), roughness=.34)

def surface(name, rings, mat, bones, sides=24, subdivide=False, variant=None):
    # Rings provide independent width, depth and center, so each contour is authored.
    verts = []
    head_part = set(bones) == {"Head"}
    for x, y, z, width, depth in rings:
        z -= .045 if head_part else 0
        if head_part and mat not in (hair, scarf):
            x, y, width, depth = x*.88, y*.92, width*.88, depth*.92
        z = proportion(z)

        for i in range(sides):
            phase = math.tau * i / sides
            verts.append((x + width * math.cos(phase), y + depth * math.sin(phase), z))
    faces = [tuple(reversed(range(sides)))]
    for r in range(len(rings)-1):
        for i in range(sides):
            nxt = (i+1) % sides
            faces.append((r*sides+i,r*sides+nxt,(r+1)*sides+nxt,(r+1)*sides+i))
    faces.append(tuple(range((len(rings)-1)*sides,len(rings)*sides)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    uv = mesh.uv_layers.new(name="Paint")
    lengths = [0.]
    for a, b in zip(rings, rings[1:]):
        lengths.append(lengths[-1] + math.dist(a[:3], b[:3]))
    for face in mesh.polygons:
        face.use_smooth = not (name.startswith("Sneaker") and face.index in (0, len(mesh.polygons)-1))
        start = min(mesh.loops[i].vertex_index % sides for i in face.loop_indices)
        end = max(mesh.loops[i].vertex_index % sides for i in face.loop_indices)
        for i in face.loop_indices:
            r, column = divmod(mesh.loops[i].vertex_index, sides)
            uv.data[i].uv = ((sides if start == 0 and end == sides-1 and column == 0 else column)/sides,
                             lengths[r]/max(.001,lengths[-1]))
    for bone, weights in bones.items():
        group = obj.vertex_groups.new(name=bone)
        for ring, weight in enumerate(weights):
            if weight:
                group.add(list(range(ring*sides,(ring+1)*sides)), weight, "REPLACE")
    if subdivide:
        modifier = obj.modifiers.new("Surface smoothing", "SUBSURF")
        modifier.levels = 1
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    pieces.append((obj, variant))

def solid(name, rings, mat, bone, sides=16, smooth=False, variant=None):
    surface(name, rings, mat, {bone:[1]*len(rings)}, sides, smooth, variant)

solid("Sculpted face", [
    (0,-.008,1.403,.032,.033),(0,-.012,1.423,.056,.055),
    (0,-.004,1.452,.078,.073),(0,.001,1.493,.091,.082),
    (0,.005,1.536,.092,.078),(0,.008,1.58,.085,.075),
    (0,.005,1.612,.059,.056),(0,.003,1.626,.019,.021)], skin, "Head", 32, True)
solid("Neck",[(0,0,1.225,.054,.048),(0,0,1.296,.044,.041),(0,0,1.325,.037,.036),(0,-.002,1.382,.042,.039)],skin,"Spine")
solid("Shaped hoodie", [
    (0,0,.738,.143,.084),(0,0,.754,.151,.091),(0,-.002,.78,.159,.096),(0,0,.814,.153,.091),(0,0,.92,.131,.082),
    (0,-.006,1.062,.154,.1),(0,.001,1.181,.188,.089),
    (0,.004,1.246,.141,.073),(0,.002,1.282,.065,.059)],top,"Spine",32,True)
solid("Folded hood",[(0,-.034,1.223,.068,.057),(0,-.005,1.247,.092,.083),(0,.02,1.291,.081,.069),(0,.028,1.328,.049,.052)], top,"Spine")
for side in (-1, 1):
    solid("Drawstring",[(side*.027,-.104,1.035,.0032,.0031),
                         (side*.029,-.104,1.137,.0035,.0035),
                         (side*.019,-.081,1.237,.004,.004)],strings,"Spine",8)
solid("Kangaroo pocket",[(0,-.086,.868,.054,.009),(0,-.1,.886,.085,.014),(0,-.106,.946,.068,.012),(0,-.107,.956,.045,.006)],top,"Spine")
solid("T-shirt",[(0,0,.779,.126,.073),(0,-.003,.94,.131,.088),
                 (0,-.004,1.127,.144,.097),(0,0,1.23,.105,.071)],tee,"Spine",24)
# Open cardigan front panels leave the white shirt visible through the center.
for side in (-1, 1):
    solid("Cardigan front",[(side*.093,-.027,.738,.076,.052),(side*.094,-.027,.762,.085,.057),
          (side*.1,-.03,.845,.092,.063),(side*.108,-.03,1.038,.09,.073),
          (side*.102,-.015,1.171,.105,.086),(side*.083,0,1.247,.073,.058)],
          cream,"Spine",20,True)
    for z in (.79,.87,.95,1.03):
        solid("Cardigan button",[(side*.037,-.09,z-.007,.007,.005),
               (side*.037,-.104,z,.009,.005),(side*.037,-.09,z+.007,.007,.004)],
               buttons,"Spine",10)
solid("Nose",[(0,-.078,1.48,.017,.012),(0,-.087,1.49,.019,.021),(0,-.078,1.507,.011,.014),(0,-.068,1.526,.009,.01)],skin,"Head",12)
solid("Lower lip", [(0,-.076,1.451,.012,.003),(0,-.081,1.457,.025,.004),(0,-.079,1.463,.024,.003),(0,-.077,1.467,.011,.002)],mouth,"Head",16,True)
def crown(label, height, depth, material=hair):
    solid(label, [(0,.043,1.469,.078,.035),(0,.024,1.531,.098,.058),
        (0,.016,1.591,.104,depth),(0,.009,1.621+height,.085,depth*.85),
        (0,.006,1.641+height,.029,.028)],material,"Head",22,True,label)

for key, crown_height, crown_depth in (
    ("Long_waves",.009,.081),("Waves",.013,.077),("Curls",.013,.079),
    ("Coils",.015,.076),("Locs",.005,.081),("Fade",-.006,.071),
    ("Ponytail",.006,.081),("Bob",.006,.087),("Braids",.004,.075),
    ("Hijab",.009,.088)):
    crown(key,crown_height,crown_depth,scarf if key=="Hijab" else hair)
for key, count, size in (("Curls",9,.024),("Coils",15,.016),("Waves",5,.025),("Fade",5,.017)):
    for i in range(count):
        angle=math.tau*i/count
        x,y=.057*math.cos(angle),.011+.05*math.sin(angle)
        tip=1.646+.012*math.cos(i*2)
        solid(key+" lock",[(x,y,1.598,size*.73,size*.77),
            (x,y,1.625,size,size),(x-.007,y,tip,size*.48,size*.53)],
            hair,"Head",10,False,key)
for key, count, end, radius in (("Locs",8,1.454,.017),("Braids",10,1.135,.013),("Bob",8,1.419,.026)):
    for i in range(count):
        angle=math.pi*(.09+.82*i/max(1,count-1))
        x,y=.094*math.cos(angle),.084*math.sin(angle)
        solid(key+" section",[(x*1.15,y,end+(i%3)*.02,radius*.49,radius*.53),
            (x*1.1,y,1.519,radius,radius),(x*.81,y,1.613,radius*.92,radius)],
            hair,"Head",10,False,key)
solid("Gathered ponytail",[(.015,.146,1.172,.025,.023),(.016,.149,1.292,.044,.036),
    (.003,.141,1.447,.044,.051),(0,.085,1.57,.029,.035)],hair,"Head",18,True,"Ponytail")
solid("Hijab shoulder drape",[(0,.012,1.162,.113,.066),(0,.005,1.224,.153,.079),
    (0,.011,1.326,.115,.085),(0,.035,1.425,.101,.073),(0,.044,1.502,.085,.044)],
    scarf,"Head",24,True,"Hijab")
solid("Crewneck torso",[(0,0,.734,.154,.092),(0,-.002,.811,.156,.092),
    (0,-.003,.972,.149,.093),(0,.001,1.181,.184,.086),(0,0,1.268,.074,.063)],
    crew,"Spine",28)
solid("Jacket torso",[(0,0,.737,.155,.093),(0,-.003,.835,.158,.096),
    (0,-.005,1.025,.161,.097),(0,.002,1.184,.192,.096),(0,0,1.272,.074,.068)],
    jacket,"Spine",28)
solid("Jacket zipper",[(0,-.097,.785,.004,.003),(0,-.105,1.029,.0035,.004),
    (0,-.089,1.22,.005,.005)],accent,"Spine",8,False,"Jacket_outfit")
for side, suffix in [(-1,"L"),(1,"R")]:
    for strand in range(3):
        x = side*(.059 + strand*.019)
        length = 1.025 + strand*.063 + (.027 if side < 0 else 0)
        # The outer lock falls behind the shoulder. The front locks turn away
        # from the eyes and curve back toward the chest near their ends.
        back = strand == 2
        front_depth = .067 if back else -.085
        solid("Long waves",[
             (x*1.20, front_depth+.013, length,.004,.006),
             (x*1.39, front_depth-.006, length+.048,.018,.019),
             (x*1.51, front_depth,1.237,.027,.028),
             (x*1.28, front_depth+.015,1.357,.031,.034),
             (x*1.32, -.014 if back else -.055,1.458,.030,.039),
             (x*1.21, -.018 if back else -.047,1.547,.027,.039),
             (x*.81, -.021,1.617,.024,.041),
             (side*.018, .002,1.646,.015,.029)],hair,"Head",12,True,"Long_waves")
    x = side*.035
    solid("Eye",[(x,-.068,1.517,.012,.006),(x,-.076,1.524,.023,.013),
          (x,-.069,1.532,.011,.006)],eye,"Head",16,True)
    solid("Iris",[(x,-.083,1.518,.008,.003),(x,-.089,1.525,.011,.006),
         (x,-.085,1.533,.006,.004)],accent,"Head",14,True)
    solid("Catchlight",[(x-.003,-.092,1.526,.001,.002),
         (x-.003,-.094,1.529,.0026,.002),(x-.003,-.092,1.532,.001,.001)],eye,"Head",10,True)
    solid("Brow",[(x+side*.003,-.071,1.545,.02,.005),(x,-.071,1.55,.024,.006),
         (x-side*.005,-.065,1.556,.012,.003)],hair,"Head",12,True)
    solid("Ear",[(side*.089,.004,1.465,.009,.012),(side*.093,.005,1.489,.019,.016),(side*.089,.006,1.517,.011,.011)],skin,"Head",12)
    for key in ("Round_glasses", "Square_glasses"):
        center=(-.035 if side < 0 else .035)
        middle=-.114
        samples=16 if key=="Round_glasses" else 4
        corner=math.pi/4 if samples==4 else 0
        points=[(center+.031*math.cos(math.tau*k/samples+corner),middle,
                 1.524+.022*math.sin(math.tau*k/samples+corner)) for k in range(samples)]
        for k,a in enumerate(points):
            b=points[(k+1)%samples]
            # A thin rendered rim segment is weighted to the head.
            solid("Frame",[(a[0],a[1],a[2],.0024,.0024),
                            (b[0],b[1],b[2]+.0003,.0024,.0024)],accent,"Head",6,False,key)
    for label, material in (("Hoodie", top), ("Cardigan", cream), ("Crewneck", crew), ("Jacket", jacket)):
        surface(label+" sleeve "+suffix, [
            (side*.209,-.015,.741,.034,.035),(side*.211,-.013,.766,.036,.036),
            (side*.219,-.005,.826,.043,.04),(side*.228,.006,.923,.053,.051),
            (side*.228,-.005,.961,.049,.048),(side*.224,.003,1.012,.054,.052),
            (side*.214,.007,1.095,.061,.055),(side*.174,.003,1.198,.061,.057),
            (side*.151,.005,1.233,.044,.044)],
            material, {"Forearm"+suffix:[1,1,1,.83,.64,.37,.06,0,0],
                       "Arm"+suffix:[0,0,0,.17,.36,.63,.94,1,1]},14,True)
    solid("Mitten hand "+suffix, [(side*.205,-.025,.655,.022,.02),
        (side*.206,-.033,.688,.036,.024),(side*.208,-.029,.722,.037,.029),
        (side*.209,-.016,.756,.031,.03),(side*.21,-.012,.779,.026,.027)],skin,"Forearm"+suffix,18,True)
    solid("Thumb "+suffix,[(side*.178,-.044,.685,.008,.01),(side*.174,-.044,.713,.014,.013),
        (side*.183,-.032,.746,.016,.015)],skin,"Forearm"+suffix,12,True)
    x=side*.086
    for label, fabric, width in (("Straight",denim,1),("Chinos",chinos,.91),("Wide",denim,1.19)):
        # The upper bridge is tucked inside the two thighs at the crotch and
        # has the same fabric and weights as the selected trousers.
        if side < 0:
            surface(label+" seat",[(0,.014,.687,.077,.052),(0,.013,.722,.117,.065),
                (0,.01,.763,.139,.076),(0,.009,.803,.134,.07)],fabric,
                {"Hips":[1,1,1,1]},18,False,label+"_trousers")
        rings=[(x,.013,.071,.046,.047),(x,.013,.106,.050,.049),
          (x,.005,.16,.047,.043),(x,.014,.195,.051,.05),
          (x,.009,.31,.051,.05),(x,-.002,.408,.057,.055),(x,.009,.53,.066,.065),
          (x,.015,.664,.078,.081),(x*.85,.012,.776,.077,.08)]
        rings=[(px,py,pz,rx*width,ry) for px,py,pz,rx,ry in rings]
        surface(label+" trousers "+suffix,rings,fabric,
          {"Shin"+suffix:[1,1,1,1,1,.55,.03,0,0],"Thigh"+suffix:[0,0,0,0,0,.45,.97,1,1]},24,False,label+"_trousers")
    solid("Sneaker sole "+suffix,[(x,-.038,.002,.051,.099),(x,-.039,.008,.057,.107),
        (x,-.039,.019,.057,.104),(x,-.039,.027,.053,.102)],sole,"Shin"+suffix,22)
    solid("Sneaker upper "+suffix,[(x,-.042,.019,.051,.1),(x,-.045,.033,.053,.101),
        (x,-.043,.048,.05,.095),(x,-.021,.062,.046,.074),
        (x,.005,.079,.04,.05),(x,.007,.102,.036,.04)],shoe,"Shin"+suffix,22)
    for i in range(3):
        y = -.052 - i*.014
        z = .076 - i*.007
        solid("Lace "+suffix,[(x,y,z-.004,.019,.004),(x,y,z,.021,.004),
            (x,y,z+.003,.015,.003)],laces,"Shin"+suffix,10)

armature = bpy.data.armatures.new("Campus skeleton")
rig = bpy.data.objects.new("Campus rig", armature)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
def bone(name, head, tail, parent=None):
    item = armature.edit_bones.new(name)
    item.head = (*head[:2], proportion(head[2]))
    item.tail = (*tail[:2], proportion(tail[2]))
    if parent:
        item.parent = armature.edit_bones[parent]

bone("Hips",(0,0,.76),(0,0,.87))
bone("Spine",(0,0,.87),(0,0,1.3),"Hips")
bone("Head",(0,0,1.325),(0,0,1.565),"Spine")
for side,suffix in [(-1,"L"),(1,"R")]:
    bone("Arm"+suffix,(side*.153,0,1.22),(side*.227,0,.997),"Spine")
    bone("Forearm"+suffix,(side*.227,0,.997),(side*.209,-.015,.751),"Arm"+suffix)
    bone("Thigh"+suffix,(side*.086,0,.755),(side*.086,0,.413),"Hips")
    bone("Shin"+suffix,(side*.086,0,.413),(side*.086,.01,.105),"Thigh"+suffix)
bpy.ops.object.mode_set(mode="OBJECT")
def assemble(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh = bpy.context.object
    mesh.name = name
    mesh.data.name = name
    mesh.data.validate(clean_customdata=False)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh.parent = rig
    mod = mesh.modifiers.new("Shared skeleton","ARMATURE")
    mod.object = rig
    return mesh

groups = {}
outfits = {top:"Hoodie_outfit",strings:"Hoodie_outfit",cream:"Cardigan_outfit",
           tee:"Cardigan_outfit",buttons:"Cardigan_outfit",crew:"Crewneck_outfit",
           jacket:"Jacket_outfit"}
for part, variant in pieces:
    group = variant or outfits.get(part.data.materials[0], "Shared_body")
    groups.setdefault(group, []).append(part)
meshes = [assemble(name, parts) for name, parts in groups.items()]

bpy.context.scene.render.fps = 24
rig.animation_data_create()
for name, frames, amplitude in [("Idle",48,.03),("Walk",24,.43),("Run",18,.79),("Jump",24,0)]:
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data.action = action
    for frame in range(1, frames+2, 2):
        t = (frame-1)/frames
        rig.pose.bones["Hips"].location = (
            .008 * math.sin(math.tau*t) if name == "Idle" else 0,
            0,
            .004 * math.cos(math.tau*t) if name == "Idle" else 0,
        )
        rig.pose.bones["Hips"].keyframe_insert("location", frame=frame)
        for pose in rig.pose.bones:
            pose.rotation_mode = "XYZ"
            suffix = pose.name[-1]
            wave = math.sin(math.tau*t + (math.pi if suffix=="R" else 0))
            angle = 0
            if pose.name == "Spine":
                angle = .032*math.sin(math.tau*t) if name=="Idle" else -.07
            elif pose.name.startswith("Thigh"):
                angle = amplitude*wave if name!="Jump" else (-.66 if suffix=="L" else .28)*math.sin(math.pi*t)
            elif pose.name.startswith("Shin"):
                angle = (.15+amplitude*.77)*max(0,-math.cos(math.tau*t+(math.pi if suffix=="R" else 0))) if name in ("Walk","Run") else .85*math.sin(math.pi*t) if name=="Jump" else .03
            elif pose.name.startswith("Forearm"):
                angle = -.12-amplitude*.48 if name!="Jump" else -.52*math.sin(math.pi*t)
            elif pose.name.startswith("Arm"):
                angle = -amplitude*wave*.65 if name!="Jump" else -.6*math.sin(math.pi*t)
            pose.rotation_euler = (angle,0,0)
            pose.keyframe_insert("rotation_euler",frame=frame)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action)
    track.mute = True
    rig.animation_data.action = None

rig.animation_data.action = bpy.data.actions["Idle"]
bpy.context.scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"campus-green.blend"))
bpy.ops.export_scene.gltf(filepath=str(OUT/"campus-green.glb"),export_format="GLB",
    export_animations=True,export_animation_mode="ACTIONS",export_apply=True,
    export_image_format="JPEG", export_draco_mesh_compression_enable=True)
print("SOCIALU_AVATAR_EXPORTED", sum(len(mesh.data.polygons) for mesh in meshes))
