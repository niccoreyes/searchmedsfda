const { withMainActivity } = require('expo/config-plugins');

const OVERRIDE = `
  // The list of open apps shows this screen live, and only this says that the list is in front.
  override fun onTopResumedActivityChanged(isTopResumedActivity: Boolean) {
    super.onTopResumedActivityChanged(isTopResumedActivity)
    app.rxbuilder.localonly.Cover.onTop(this, isTopResumedActivity)
  }
`;

module.exports = (config) =>
  withMainActivity(config, (it) => {
    const start = 'class MainActivity : ReactActivity() {';
    if (!it.modResults.contents.includes(start)) throw new Error('MainActivity looks different: check how patients are hidden in the list of open apps.');
    if (!it.modResults.contents.includes('Cover.onTop')) it.modResults.contents = it.modResults.contents.replace(start, start + OVERRIDE);
    return it;
  });
