module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // The Study Materials editor (Milkdown) ships class static blocks, which
    // babel-preset-expo does not transform on its own.
    plugins: ['@babel/plugin-transform-class-static-block'],
  };
};
