/** Object names CLIP chooses from when naming the tapped object. Weighted toward things found in museums. */
export const VOCAB = [
  'bottle', 'cup', 'mug', 'vase', 'bowl', 'plate', 'teapot', 'jug', 'pitcher', 'wine glass', 'jar', 'basket',
  'knife', 'spoon', 'fork', 'candle', 'candlestick', 'lamp', 'lantern', 'book', 'clock', 'watch', 'mirror',
  'chair', 'stool', 'table', 'desk', 'bed', 'sofa', 'cabinet', 'chest', 'box', 'shoe', 'boot', 'hat', 'helmet',
  'fan', 'umbrella', 'scissors', 'key', 'lock', 'comb', 'brush', 'hairbrush', 'violin', 'guitar', 'lute', 'drum',
  'flute', 'piano', 'harp', 'trumpet', 'ring', 'necklace', 'earring', 'bracelet', 'crown', 'brooch', 'coin',
  'sword', 'dagger', 'shield', 'bow', 'arrow', 'axe', 'hammer', 'saw', 'anvil', 'pen', 'pencil', 'inkwell',
  'paper', 'letter', 'map', 'globe', 'telescope', 'compass', 'camera', 'phone', 'laptop', 'keyboard', 'headphones',
  'glasses', 'sunglasses', 'bag', 'handbag', 'backpack', 'purse', 'wallet', 'belt', 'glove', 'scarf', 'dress',
  'coat', 'shirt', 'sock', 'pillow', 'blanket', 'rug', 'curtain', 'flower', 'plant', 'tree', 'apple', 'orange',
  'banana', 'grapes', 'lemon', 'bread', 'cheese', 'fish', 'egg', 'cake', 'pear', 'cherry', 'skull', 'doll',
  'toy', 'ball', 'kite', 'bicycle', 'car', 'boat', 'ship', 'cart', 'wheel', 'bell', 'kettle', 'pot', 'pan',
  'ladle', 'tray', 'dish', 'shell', 'feather', 'mask', 'statue', 'figurine', 'stone', 'cross', 'rosary',
  'pipe', 'tobacco pipe', 'cigarette', 'dice', 'playing cards', 'chess piece', 'candelabrum', 'birdcage',
  'cat', 'dog', 'horse', 'bird', 'parrot', 'cow', 'sheep', 'rabbit', 'butterfly',
] as const;

export function topLabels(scores: { label: string; score: number }[], k = 3) {
  return [...scores].sort((a, b) => b.score - a.score).slice(0, k);
}
