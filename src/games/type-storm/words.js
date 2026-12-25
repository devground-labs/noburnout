const list = s => s.trim().split(/\s+/);

/** Everyday words. */
export const CLASSIC = list(`
  ant arm art acorn album angel apple arrow autumn almond anchor animal artist airport amazing avocado adventure alphabet
  bag bee bus bake bath bird boat beach bread brush banana basket bridge butter balloon bicycle blanket breakfast butterfly
  cat cup cake calm coin cloud chair clock candle carrot castle coffee cabinet camera chicken curtain chocolate crocodile
  dog day duck door dance dream drink dragon dinner doctor desert diamond dolphin dessert delivery dinosaur
  egg ear east echo eagle earth elbow engine energy evening elephant envelope electric everybody
  fan fox fish fork farm flame forest flower friend finger feather firefly fountain football furniture fantastic
  gem gold gift goat grape green giant garden guitar galaxy giraffe glitter grandma greenhouse generous
  hat hen hill hand honey house horse hammer helmet honest harvest holiday hospital handwriting headphones
  ice ink idea iron island igloo insect inside iceberg imagine invent interesting instrument
  jam jet jar joke jump juice jelly jungle jacket journey jellyfish jigsaw
  key kit kite king kind koala kettle kitten kitchen kingdom kangaroo keyboard
  leg log lake lamp leaf lemon light laugh letter lizard ladder lantern library lemonade lighthouse
  map mud moon milk mint music mango money mirror monkey market morning meadow mushroom mountain motorcycle
  net nut nest nose north night needle napkin nature number noodles notebook newspaper neighbour
  oak owl oven ocean olive onion orange otter office orchard octopus outside orchestra
  pan pie park pond paint piano pearl pencil pepper planet pirate pumpkin penguin picture pineapple porcupine
  queen quick quiet quilt quack quest quarter question
  rain ring road rock river robot radio rabbit rocket ribbon ruler rainbow raccoon restaurant raspberry
  sun sky snow star soup sheep smile spoon stone school silver summer spider sandwich snowman squirrel strawberry sunflower
  tea toy tree tent train tiger toast table ticket tomato turtle tunnel teacher thunder telescope toothbrush
  umbrella uncle under unicorn uniform upstairs useful utensil
  van vase vest violin valley village vanilla vacation volcano vegetable
  web wind wolf wave water whale wheel window winter wizard weather whisper walnut waterfall watermelon
  yak yarn yard yellow yogurt yawn yesterday young
  zip zoo zebra zero zigzag zipper zone zucchini`);

/** Code you might really type. Letters, digits and _ . ( ) ; only, and always a letter first. */
export const CODE = list(`
  and any api args array async await append() assert() abs(x); addItem() array.map() arr.length; api_key
  bit bool byte break; buffer branch bind(this) build() base64 bool_flag backup.sql
  css char const class catch cache count() continue; close(); config.yml commit_id console.log() clearCache();
  def done; delete debug() default deque() do_work() data.json docker.run() dict.keys(); date.now()
  env else enum elif end; error exec() export encode() emit(event) event.key
  for from false float fetch() filter() final finally f.close() file_path find_all() flush();
  get get() git goto; group_by global getUser() go.mod get_token(); graph.add()
  hash heap html hook() http2 has(key) handle() header hash_map hostname host.port
  if(x) int int64 import index init() isNaN() interface is_valid items.pop() index.html
  jq json join() job_id json.dump() jump() jwt_token
  key kill() kernel keys() key_code kwargs keyboard.on()
  let len() list log() lambda loop() local_var length; load_data() list.sort();
  map max() main() match merge() math.pi module mutex my_list.add() matrix math.floor()
  new nil none null; node npm next() number namespace num_rows new_node();
  or os.path open() object offset on_click() object.keys() output.txt
  pop() ptr pass; print() public parse() pipe() push(x); private promise process.exit() package.json
  queue query() quit(); q.push() quicksort() queue.pop()
  ref regex return; range(10) reduce() reset() redis.get() request() render(); read_file() router.use()
  set() self sql sort() static string struct switch slice(1); sum(x) server.js sys.argv setState() str.split()
  try this; type true throw token tuple() test() trim() table_name to_string() time.sleep(1);
  use url uint8 update() utf8 user_id undefined usestate() unsigned unit_test() url.parse()
  var void; val value() vector vue.js virtual version version_id validate()
  while with where watch() write() webpack window.open() worker_id
  xor xml x_axis xhr.send() x.length;
  yaml yield; yarn year() y_axis yargs.argv
  zip() zero zindex zsh zlib z_index zone_id`);
