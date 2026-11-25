(function(root){
  'use strict';
  root.BattleBrosAstronautGuide={create(THREE,box){
    const materials=[0xd8d9d2,0x354b56,0x8b9993].map(color=>new THREE.MeshLambertMaterial({color}));
    const root=new THREE.Group();
    function cube(parent,material,x,y,z,w,h,d){
      const mesh=new THREE.Mesh(box,materials[material]);
      mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);
    }
    cube(root,0,0,.46,0,.32,.38,.23);
    cube(root,0,0,.82,0,.43,.36,.36);
    cube(root,1,0,.83,.185,.32,.19,.025);
    cube(root,2,0,.49,-.18,.25,.29,.14);
    cube(root,0,-.24,.47,0,.12,.34,.13);
    const arm=new THREE.Group();arm.position.set(.24,.61,0);root.add(arm);
    cube(arm,0,0,-.14,0,.12,.34,.13);
    cube(root,1,-.10,.15,0,.13,.30,.16);
    cube(root,1,.10,.15,0,.13,.30,.16);
    return {root,arm,materials};
  }};
})(globalThis);
