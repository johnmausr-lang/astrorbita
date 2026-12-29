set -eu
mkdir -p dist/{icons,fonts,three,socket.io}
cp -R web/. dist/
tar xzf speech.tar.gz -C dist
cp node_modules/three/build/three.{core,module}.js dist/three/
cp node_modules/@fontsource/montserrat/files/montserrat-cyrillic-900-normal.woff2 dist/fonts/
cp node_modules/lucide-static/icons/{chevron-left,chevron-right,circle-help,copy,crown,log-in,play,plus,trophy,user-round,volume-2,volume-x,x,split,users,phone-call,refresh-cw}.svg dist/icons/
cp node_modules/socket.io/client-dist/socket.io.js dist/socket.io/
