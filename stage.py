import bpy,math,os
bpy.ops.wm.read_factory_settings(use_empty=True)
def neon(name,color):
 m=bpy.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1)
 p.inputs['Emission Color'].default_value=(*color,1)
 p.inputs['Emission Strength'].default_value=1
 return m
gold=neon('Amber',(1,.51,.06));blue=neon('Ice',(.02,.42,1));pink=neon('Orchid',(.46,.065,1));metal=neon('Blue steel',(.005,.013,.072))
def ring(z,r,w,m):
 bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=w,major_segments=96,minor_segments=6,location=(0,0,z))
 bpy.context.object.data.materials.append(m)
for side in [-1,1]:
 for j,m in enumerate([blue,metal,pink,gold]):
  ring(side*(2.5+.14*j),5+j*.16,.09 if j==1 else .018,m)
for i in range(39):
 a=math.pi*(i+1)/40
 for j,m in enumerate([metal,blue if i%2 else pink]):
  x,y=(5.4-.12*j)*math.cos(a),(5.4-.12*j)*math.sin(a)
  bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,0),scale=(.02 if j else .19,.03 if j else .19,4.7 if j else 5.3))
  bpy.context.object.data.materials.append(m)
 for z in [-2.32,2.32]:
  bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=.07,location=(x,y,z))
  bpy.context.object.data.materials.append(gold)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=os.path.abspath('web/arena.glb'),export_format='GLB')
