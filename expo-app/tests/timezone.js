/** The tests run where the app is used, so that dates are checked against a real local midnight. */
module.exports = () => {
  process.env.TZ = 'Asia/Manila';
};
