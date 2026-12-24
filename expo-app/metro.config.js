const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The packed drug list: plain for phones, gzipped for browsers.
config.resolver.assetExts.push('pack', 'packgz');

module.exports = config;
