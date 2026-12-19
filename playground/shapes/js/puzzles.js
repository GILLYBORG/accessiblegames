/* Shapes mat puzzles. Original designs.
   Tangram: each picture is the list of its pieces, each piece a polygon (in squares of the grid).
   The page works out which piece each polygon is (big, middle or small triangle, square,
   parallelogram) and which ways round it fits. a = the square root of 2.
   Pentomino: rows of the outline ("X" = a square), and one way to solve it
   ([letter, quarter turns, flipped, x, y]) for the "Show me where" help. */
(function () {
  "use strict";
  var a = Math.SQRT2, h = a / 2;
  window.SHAPES_PUZZLES = {
    tangram: [
      { id: "t-small-square", name: "Small square", easy: true, polys: [
        [[0, 0], [2, 0], [0, 2]], [[2, 0], [2, 2], [1, 1]], [[0, 2], [2, 2], [1, 1]]] },
      { id: "t-tent", name: "Tent", easy: true, polys: [
        [[2, 2], [4, 2], [2, 0]], [[0, 2], [2, 2], [1, 1]], [[2, 2], [2, 0], [1, 1]]] },
      { id: "t-boat", name: "Boat", easy: true, polys: [
        [[2, -2], [2, 2], [0, 0]], [[2, 0], [2, 2], [4, 2]], [[0, 2], [2, 2], [1, 3]], [[2, 2], [4, 2], [3, 3], [1, 3]]] },
      { id: "t-house", name: "House", easy: true, polys: [
        [[0, 2], [4, 2], [2, 0]], [[0, 2], [4, 2], [2, 4]], [[0, 2], [2, 4], [0, 4]], [[4, 2], [4, 4], [3, 3]], [[4, 4], [2, 4], [3, 3]]] },
      { id: "t-square", name: "Big square", polys: [
        [[0, 0], [4, 0], [2, 2]], [[0, 0], [2, 2], [0, 4]], [[4, 4], [2, 4], [4, 2]], [[4, 0], [4, 2], [3, 1]],
        [[2, 2], [3, 1], [4, 2], [3, 3]], [[2, 2], [3, 3], [1, 3]], [[0, 4], [1, 3], [3, 3], [2, 4]]] },
      { id: "t-cat", name: "Cat", polys: [
        [[1, 1], [2, 2], [1, 3], [0, 2]], [[0, 2], [1, 1], [0, 0]], [[2, 0], [2, 2], [1, 1]],
        [[0, 6], [4, 6], [2, 4]], [[0, 2], [0, 6], [2, 4]], [[0, 6], [-2, 6], [0, 4]], [[3, 5], [4, 6], [6, 6], [5, 5]]] },
      { id: "t-rabbit", name: "Rabbit", polys: [
        [[0, 3], [2 * a, 3 + 2 * a], [0, 3 + 2 * a]], [[0, 3], [2 * a, 3], [2 * a, 3 + 2 * a]],
        [[0, 3 + 2 * a], [-2, 3 + 2 * a], [0, 1 + 2 * a]],
        [[0, 3 - a], [a, 3 - a], [a, 3], [0, 3]],
        [[0, 3 - a], [a, 3 - a], [a, 3 - 2 * a]],
        [[0, 3 - a], [0, 1 - a], [1, -a], [1, 2 - a]],
        [[2 * a, 2 + a], [2 * a, 4 + a], [2 * a + 1, 3 + a]]] },
      { id: "t-swan", name: "Swan", polys: [
        [[1, 2], [5, 2], [3, 4]], [[5, 2], [7, 4], [3, 4]], [[5, 2], [7, 2], [7, 0]], [[1, 2], [2, 1], [3, 2]],
        [[1, 2], [1, 0], [2, -1], [2, 1]], [[1, 0], [2, -1], [1, -2], [0, -1]], [[0, -1], [1, -2], [-1, -2]]] },
      { id: "t-person", name: "Person", polys: [
        [[2 - h, 2 - a], [2 + h, 2 - a], [2 + h, 2], [2 - h, 2]], [[0, 2], [4, 2], [2, 4]],
        [[0, 2], [1, 3], [0, 4]], [[4, 2], [4, 4], [3, 3]], [[0, 6], [4, 6], [2, 4]],
        [[1, 6], [3, 6], [1, 8]], [[3, 6], [5, 6], [4, 7], [2, 7]]] },
      { id: "t-fish", name: "Fish", polys: [
        [[0, 2], [2, 0], [4, 2]], [[0, 2], [4, 2], [2, 4]], [[4, 2], [6, 0], [6, 2]], [[4, 2], [6, 2], [5, 3]],
        [[1, 1], [2, 0], [2, -2], [1, -1]], [[1, 3], [2, 4], [1, 5], [0, 4]], [[0, 2], [-1, 1], [-1, 3]]] }
    ],
    pento: [
    {"id":"p-rect3x5","name":"3 by 5 rectangle","rows":["XXXXX","XXXXX","XXXXX"],"sol":[["Y",3,0,0,0],["T",1,0,2,0],["L",3,1,0,1]]},
    {"id":"p-rect4x5","name":"4 by 5 rectangle","rows":["XXXXX","XXXXX","XXXXX","XXXXX"],"sol":[["V",0,0,0,0],["P",1,1,1,0],["Y",0,0,3,0],["L",3,0,0,2]]},
    {"id":"p-rect5x5","name":"5 by 5 square","rows":["XXXXX","XXXXX","XXXXX","XXXXX","XXXXX"],"sol":[["U",1,0,0,0],["F",0,0,1,0],["Y",0,0,3,0],["L",3,0,0,2],["I",0,0,0,4]]},
    {"id":"p-rect5x6","name":"5 by 6 rectangle","rows":["XXXXXX","XXXXXX","XXXXXX","XXXXXX","XXXXXX"],"sol":[["Y",2,0,0,0],["F",3,0,1,0],["L",1,1,2,0],["X",0,0,3,1],["P",3,1,0,3],["U",0,0,3,3]]},
    {"id":"p-rect6x10","name":"6 by 10 rectangle","rows":["XXXXXXXXXX","XXXXXXXXXX","XXXXXXXXXX","XXXXXXXXXX","XXXXXXXXXX","XXXXXXXXXX"],"sol":[["Z",0,0,0,0],["P",3,0,2,0],["T",0,0,4,0],["N",3,1,6,0],["Y",2,0,0,1],["F",0,0,7,1],["V",0,0,3,2],["U",0,0,4,2],["L",0,1,8,2],["W",3,0,0,3],["X",0,0,6,3],["I",0,0,2,5]]},
    {"id":"p-rocket","name":"Rocket","rows":["..X..",".XXX.",".XXX.",".XXX.",".XXX.","XXXXX","X...X"],"sol":[["X",0,0,1,0],["U",0,0,1,2],["W",1,0,0,4],["F",1,0,2,4]]},
    {"id":"p-tree","name":"Tree","rows":["..X..",".XXX.",".XXX.","XXXXX",".XXX.","XXXXX","..X..","..X..",".XXX."],"sol":[["P",2,0,1,0],["Y",2,0,3,1],["U",3,0,0,3],["V",0,0,2,3],["T",2,0,1,6]]},
    {"id":"p-robot","name":"Robot","rows":[".XXX.",".XXX.","..X..","XXXXX","XXXXX",".XXX.",".XXX.",".X.X."],"sol":[["U",2,0,1,0],["V",0,0,2,1],["P",0,1,0,3],["N",0,0,1,4],["L",2,1,3,4]]},
    {"id":"p-boat","name":"Sailboat","rows":["...X....","...XX...","...XXX..","...XXXX.","...X....","XXXXXXXX",".XXXXXX."],"sol":[["L",0,0,3,0],["W",0,0,4,1],["V",0,0,3,4],["P",1,0,0,5],["Y",3,1,4,5]]},
    {"id":"p-cat","name":"Cat","rows":["X.X.....","XXX....X","XXXXXXXX",".XXXXXXX",".XX..XX."],"sol":[["U",0,0,0,0],["L",3,0,4,1],["T",0,0,0,2],["F",1,1,2,2],["P",1,1,5,3]]},
    {"id":"p-dog","name":"Dog","rows":["..X......","XXXX....X","XXXXXXXXX","..XXXXXX.","..XX..XX."],"sol":[["Z",1,0,0,0],["Y",1,0,1,1],["F",3,1,6,1],["W",0,0,5,2],["P",1,1,2,3]]},
    {"id":"p-fish","name":"Fish","rows":["..XXXX...",".XXXXX.XX","XXXXXXXXX",".XXXXX.XX","..XXX...."],"sol":[["V",1,0,2,0],["Z",1,0,3,0],["F",2,1,0,1],["U",3,0,7,1],["Y",3,0,4,2],["P",3,1,2,3]]},
    {"id":"p-house","name":"House","rows":["....X...","..XXXX..",".XXXXXX.","XXXXXXXX",".XXXXXX.",".XXXXXX.",".XX..XX."],"sol":[["X",0,0,3,0],["N",2,1,2,1],["Y",0,0,0,2],["P",3,0,5,2],["L",0,1,1,3],["T",2,0,3,3],["U",3,0,5,4]]}

    ]
  };
})();
