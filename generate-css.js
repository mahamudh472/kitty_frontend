const postcss = require('postcss');
const tailwindcss = require('@tailwindcss/postcss');
const fs = require('fs');
const path = require('path');

const tailwindInputPath = path.resolve(__dirname, 'src/styles/tailwind.css');
const customCssPath = path.resolve(__dirname, 'src/styles/custom.css');
const outputPath = path.resolve(__dirname, 'src/styles/output.css');

const tailwindCss = fs.readFileSync(tailwindInputPath, 'utf8');
const customCss = fs.readFileSync(customCssPath, 'utf8');

postcss([tailwindcss()])
  .process(tailwindCss, { from: tailwindInputPath, to: outputPath })
  .then((result) => {
    let finalCss = result.css;
    finalCss += '\n/* Custom Utilities */\n' + customCss;
    fs.writeFileSync(outputPath, finalCss);
    console.log('Tailwind CSS generated successfully at src/styles/output.css');
    if (result.warnings().length) {
      console.warn(result.warnings().toString());
    }
  })
  .catch((err) => {
    console.error('Error generating Tailwind CSS:', err);
    process.exit(1);
  });
