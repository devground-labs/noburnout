const list = s => s.trim().split(/\s+/);

/** Common five-letter words. */
export const CLASSIC = list(`
  about above actor adult after again agent agree ahead alarm album alert alike alive allow alone along amber among angel
  angle ankle apple apron arena argue arise armor aside aware awake bacon badge baker basic basil beach beard begin being
  bench berry birth blade blank blaze blend block bloom board boost booth brain brave bread break brick bride brief bring
  broad brook broom brown brush build bunch cabin cable camel canal candy cargo carry carve catch cause cedar chain chair
  chalk charm chart chase cheap check cheek cheer chess chest chief child choir chose civic claim clean clear clerk click
  cliff climb clock close cloth cloud clown coach coast cocoa color coral couch count court cover craft crane cream creek
  crisp cross crowd crown crust curve cycle daily dairy daisy dance delay depth diary diner dough dozen draft drain drama
  dream dress drink drive eager eagle early earth eight elbow empty enjoy enter equal event every exact extra fable faith
  fancy feast fence ferry fever field fifty final flame flash fleet float flock flood floor flour fluid focus force forty
  found frame fresh front frost fruit funny ghost giant given glass globe glove goose grace grade grain grand grape graph
  grass great green greet group guard guess guest guide habit happy heart heavy hedge hello hobby honey horse hotel house
  human humor igloo image inner ivory jelly jewel joint jolly judge juice kayak knife knock label labor large later laugh
  layer learn lemon level light limit local lodge loyal lucky lunch magic major mango maple march marry match maybe mayor
  medal melon mercy merry metal minor model money month moral mount mouse mouth movie music night noble noise north novel
  nurse ocean offer olive onion orbit order other otter outer owner paint panda panel paper party pasta patch peace peach
  pearl pedal phone photo piano piece pilot pizza place plain plane plant plate plaza point polar porch pound power press
  price pride prize proud puppy queen quest quick quiet quilt quite radio raise ranch range rapid reach ready relax reply
  ridge right river roast robin robot rocky rough round royal ruler salad sauce scale scarf scene scout seven shade shape
  share sharp sheep shelf shell shine shirt shore short silly skate skill sleep slice slide small smart smile smoke snack
  solar solid sound south space spark speak speed spend spice spoon sport squad stage stair stamp stand start steam steel
  stick stone store storm story stove sugar sunny sweet swift swing table taste teach thank thick thing think third three
  tiger toast today tooth topic torch total touch towel tower trail train treat trend tribe truck trust truth tulip twice
  uncle under unity upper urban usual value video visit vivid voice wagon waste watch water whale wheat wheel white whole
  windy woman world worry write yacht young youth zebra`);

/** Five-letter words from computing. */
export const TECH = list(`
  abort admin adobe agile alias apple array ascii async audio audit await azure batch block board bytes build
  cache chart chips class click clone cloud codec codes const cores crash crawl cyber cycle debug delta dirty
  drive draft email embed emoji entry enums epoch error event excel fetch fiber field final flags flash float focus forks
  frame graph group guard hacks hooks https icons image index infra input inode intel issue items
  joins kafka layer lexer limit links linux lists local login logic loops macro maven media merge
  metal micro mixin mocks model modem mongo mouse mutex mysql nginx nodes octal oauth panel parse paste patch pause
  pivot pixel ports print prism probe proxy query queue quota radix react redis regex reset retry robot roots route
  scala scale scope setup shard shell shift slack slice smoke solid spawn split stack state store style
  super swift table tasks tests theme throw timer token tools topic touch trace track trunk tuple types ultra union unzip
  using utils value vault video virus watch while width wired world write yield`);
